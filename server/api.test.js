const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { Duplex } = require("node:stream");
const app = require("./server");

// Feed a complete HTTP request through Node's parser and Express without a
// listening port. Only the MySQL pool is replaced. No real data is touched.
function request(pool, method, path, body) {
    app.locals.pool = pool;
    const text = typeof body === "string" ? body : JSON.stringify(body) ?? "";
    const server = http.createServer(app);
    return new Promise((resolve, reject) => {
        let response = "";
        const socket = new Duplex({
            read() {},
            write(chunk, encoding, done) { response += chunk.toString(); done(); },
        });
        socket.on("error", reject);
        socket.on("finish", () => {
            try {
                const [headers, raw] = response.split("\r\n\r\n");
                assert.match(headers, /Content-Type: application\/json/i);
                resolve({ status: Number(headers.split(" ")[1]), body: JSON.parse(raw) });
            } catch (err) { reject(err); }
        });
        server.emit("connection", socket);
        socket.push([
            method + " " + path + " HTTP/1.1", "Host: localhost", "Connection: close",
            "Content-Type: application/json", "Content-Length: " + Buffer.byteLength(text), "", text,
        ].join("\r\n"));
    });
}

const row = { id: 4, name: "Test Pizza", category: "Pizza", price: "1600.00", is_available: 1 };
const order = { customer_name: " Demo ", items: [{ dish_id: 4, quantity: 1 }, { dish_id: 7, quantity: 1 }], total: 1 };

function fixture(dishes = [row, { ...row, id: 7, price: "650.00" }]) {
    const events = [];
    const connection = {
        async beginTransaction() { events.push("begin"); },
        async commit() { events.push("commit"); },
        async rollback() { events.push("rollback"); },
        release() { events.push("release"); },
        async ping() { events.push("ping"); },
        async query(sql, args) {
            if (sql.startsWith("SELECT")) return [dishes.filter((dish) => dish.id === args[0])];
            events.push(args);
            return [{ insertId: 42 }];
        },
    };
    return { events, connection, async getConnection() { return connection; } };
}

test("health checks connectivity and returns the connection", async () => {
    const pool = fixture();
    const result = await request(pool, "GET", "/api/health");
    assert.deepEqual(result, { status: 200, body: { status: "ready" } });
    assert.deepEqual(pool.events, ["ping", "release"]);
});

test("database outage returns a sanitized 503 and releases the connection", async () => {
    const pool = fixture();
    pool.connection.ping = async () => { throw new Error("private details"); };
    const result = await request(pool, "GET", "/api/health");
    assert.equal(result.status, 503);
    assert.equal(result.body.error, "Database unavailable");
    assert.deepEqual(pool.events, ["release"]);
});

test("menu stays an array with decimal prices and nullable descriptions", async () => {
    const rows = [{ ...row, description: null }];
    const pool = { query: async () => [rows] };
    assert.deepEqual(await request(pool, "GET", "/api/menu"), { status: 200, body: rows });
    assert.deepEqual((await request(pool, "GET", "/api/menu/4")).body, rows[0]);
    assert.equal((await request({ query: async () => [[]] }, "GET", "/api/menu/99")).status, 404);
});

test("bad JSON and unknown paths have JSON errors", async () => {
    const bad = await request({}, "POST", "/api/orders", "{");
    assert.deepEqual(bad, { status: 400, body: { error: "Malformed JSON" } });
    assert.equal((await request({}, "GET", "/api/missing")).status, 404);
});

test("invalid orders fail before opening a transaction", async () => {
    const pool = fixture();
    for (const body of [
        {}, [], { ...order, customer_name: " " }, { ...order, customer_name: "X".repeat(121) },
        { ...order, items: [] }, { ...order, items: [null] }, { ...order, items: [{ dish_id: true }] },
        ...[null, 0, -1, true, 1.2, [], "1e2"].map(quantity => ({ ...order, items: [{ dish_id: 4, quantity }] })),
    ]) {
        const result = await request(pool, "POST", "/api/orders", body);
        assert.equal(result.status, 400);
        assert.ok(result.body.error);
    }
    assert.deepEqual(pool.events, []);
});

test("checkout computes Rs. 2250 from the two dishes, ignoring the submitted total", async () => {
    const pool = fixture();
    const result = await request(pool, "POST", "/api/orders", order);
    assert.equal(result.status, 201);
    assert.equal(result.body.orderId, 42);
    assert.equal(result.body.total_amount, 2250);
    assert.deepEqual(pool.events, [
        "begin", ["Demo", 2250], [42, 4, row.name, 1600, 1],
        [42, 7, row.name, 650, 1], "commit", "release",
    ]);
});

test("preserves legacy item aliases, default quantity and exact decimal totals", async () => {
    const pool = fixture([{ ...row, price: "0.10" }, { ...row, id: 7, price: "0.20" }]);
    const result = await request(pool, "POST", "/api/orders", {
        customer_name: "A".repeat(120), items: [{ id: "4" }, { dish_id: 7, quantity: "1" }],
    });
    assert.equal(result.body.total_amount, 0.3);
});

test("sold-out, missing and invalid-price dishes roll back and never insert", async () => {
    for (const [dishes, status] of [
        [[{ ...row, is_available: "0" }], 400], [[], 404], [[{ ...row, price: "0.00" }], 409],
        [[{ ...row, price: "99999999.99" }, { ...row, id: 7 }], 400],
    ]) {
        const pool = fixture(dishes);
        assert.equal((await request(pool, "POST", "/api/orders", order)).status, status);
        assert.deepEqual(pool.events, ["begin", "rollback", "release"]);
    }
});

test("an item insert failure rolls back and never exposes the error", async () => {
    const pool = fixture();
    const query = pool.connection.query;
    pool.connection.query = async (sql, args) => {
        if (sql.includes("INSERT INTO order_items")) throw Error("private details");
        return query(sql, args);
    };
    const result = await request(pool, "POST", "/api/orders", order);
    assert.deepEqual(result, { status: 500, body: { error: "Failed to place order" } });
    assert.deepEqual(pool.events, ["begin", ["Demo", 2250], "rollback", "release"]);
});

test("menu create and update normalize false flags and reject bad field values", async () => {
    for (const method of ["POST", "PUT"]) {
        const path = method === "POST" ? "/api/menu" : "/api/menu/4";
        const writes = [];
        const pool = { async query(sql, args) {
            if (sql.startsWith("SELECT")) return [[row]];
            writes.push(args);
            return [{ insertId: 4 }];
        } };
        for (const flag of [false, "false", "0", 0]) {
            const result = await request(pool, method, path, { ...row, is_available: flag });
            assert.equal(result.status, method === "POST" ? 201 : 200);
            assert.equal(writes.at(-1)[4], 0);
        }
        for (const invalid of [{ name: null }, { category: "X".repeat(61) }, { price: "1.234" },
            { price: true }, { description: "X".repeat(256) }, { is_available: "maybe" }]) {
            assert.equal((await request(pool, method, path, { ...row, ...invalid })).status, 400);
        }
        assert.equal(writes.length, 4);
    }
});

test("management routes preserve delete conflicts, order lists and allowed statuses", async () => {
    const referenced = { query: async () => { throw Object.assign(Error(), { code: "ER_ROW_IS_REFERENCED_2" }); } };
    assert.equal((await request(referenced, "DELETE", "/api/menu/4")).status, 409);
    const pool = { query: async () => [[]] };
    assert.deepEqual((await request(pool, "GET", "/api/orders")).body, []);
    const route = "/api/orders/42/status";
    assert.equal((await request(pool, "PUT", route, { status: ["pending"] })).status, 400);
    const stub = { query: async sql => sql.startsWith("UPDATE") ? [{ affectedRows: 1 }] : [[{ status: "delivered" }]] };
    assert.equal((await request(stub, "PUT", route, { status: "delivered" })).body.status, "delivered");
});

test("menu failures log connection codes without leaking the underlying error", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    const failure = Object.assign(new Error("sensitive database information"), { code: "ECONNREFUSED" });
    const pool = { async query() { throw new AggregateError([failure]); } };
    const result = await request(pool, "GET", "/api/menu");
    assert.deepEqual(result, { status: 500, body: { error: "Failed to load menu from database" } });
    assert.deepEqual(log.mock.calls[0].arguments, ["GET /api/menu", "ECONNREFUSED"]);
});
