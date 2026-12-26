const express = require("express");
const cors = require("cors");
const { MAX_CENTS, positiveInt, priceCents, availability, parseDish, parseOrder } = require("./validation");

const app = express();

function reportError(operation, err) {
    // AggregateError may have a blank message. Never log SQL, payloads or passwords.
    const codes = [err.code, ...(err.errors ?? []).map((cause) => cause.code)].filter(Boolean);
    console.error(operation, ...new Set(codes.length ? codes : [err.name]));
}

app.use(cors());
app.use(express.json());
app.use("/api", (req, res, next) => {
    if (["POST", "PUT"].includes(req.method) &&
        (!req.body || typeof req.body !== "object" || Array.isArray(req.body))) {
        return res.status(400).json({ error: "Expected a JSON object" });
    }
    next();
});

// Tests inject a pool through app.locals. No database is opened on import.
app.get("/api/health", async (req, res) => {
    res.set("Cache-Control", "no-store");
    let connection;
    try {
        connection = await app.locals.pool.getConnection();
        await connection.ping();
        res.json({ status: "ready" });
    } catch (err) {
        reportError("GET /api/health", err);
        res.status(503).json({ status: "unavailable", error: "Database unavailable" });
    } finally {
        connection?.release();
    }
});

// GET /api/menu - all dishes from MySQL
app.get("/api/menu", async (req, res) => {
    try {
        const [rows] = await app.locals.pool.query(
            "SELECT id, name, category, price, description, is_available FROM dishes ORDER BY id ASC"
        );
        res.json(rows);
    } catch (err) {
        reportError("GET /api/menu", err);
        res.status(500).json({ error: "Failed to load menu from database" });
    }
});

// GET /api/menu/:id - single dish or 404
app.get("/api/menu/:id", async (req, res) => {
    const dishId = positiveInt(req.params.id);
    if (!dishId) {
        return res.status(404).json({ error: "Dish not found" });
    }

    try {
        const [rows] = await app.locals.pool.query(
            "SELECT id, name, category, price, description, is_available FROM dishes WHERE id = ?",
            [dishId]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: "Dish not found" });
        }
        res.json(rows[0]);
    } catch (err) {
        reportError("GET /api/menu/:id", err);
        res.status(500).json({ error: "Failed to fetch dish from database" });
    }
});

// POST /api/orders - save order + items in a transaction and return orderId
app.post("/api/orders", async (req, res) => {
    const order = parseOrder(req.body);
    if (order.error) return res.status(400).json({ error: order.error });

    let connection;
    try {
        connection = await app.locals.pool.getConnection();
        await connection.beginTransaction();

        let totalCents = 0;
        const normalizedItems = [];

        for (const { dishId, qty } of order.items) {
            const [dishRows] = await connection.query(
                "SELECT id, name, price, is_available FROM dishes WHERE id = ?",
                [dishId]
            );

            if (dishRows.length === 0) {
                await connection.rollback();
                return res.status(404).json({ error: `Dish with id ${dishId} not found` });
            }

            const dish = dishRows[0];
            if (availability(dish.is_available) !== 1) {
                await connection.rollback();
                return res.status(400).json({ error: `${dish.name} is currently sold out` });
            }

            const cents = priceCents(dish.price);
            if (cents === null) {
                await connection.rollback();
                return res.status(409).json({ error: "Dish price unavailable" });
            }
            if (qty > Math.floor((MAX_CENTS - totalCents) / cents)) {
                await connection.rollback();
                return res.status(400).json({ error: "Order total exceeds the supported amount" });
            }
            totalCents += cents * qty;

            normalizedItems.push({
                dish_id: dish.id,
                dish_name_snapshot: dish.name,
                unit_price: cents / 100,
                quantity: qty,
            });
        }

        const calculatedTotal = totalCents / 100;
        const [orderResult] = await connection.query(
            "INSERT INTO orders (customer_name, total_amount, status) VALUES (?, ?, 'pending')",
            [order.name, calculatedTotal]
        );

        const orderId = orderResult.insertId;

        for (const entry of normalizedItems) {
            await connection.query(
                "INSERT INTO order_items (order_id, dish_id, dish_name_snapshot, unit_price, quantity) VALUES (?, ?, ?, ?, ?)",
                [orderId, entry.dish_id, entry.dish_name_snapshot, entry.unit_price, entry.quantity]
            );
        }

        await connection.commit();

        res.status(201).json({
            orderId,
            message: `Order #${orderId} placed!`,
            total_amount: calculatedTotal,
        });
    } catch (err) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (_) { }
        }
        reportError("POST /api/orders", err);
        res.status(500).json({ error: "Failed to place order" });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// POST /api/menu — Create a new dish in MySQL
app.post("/api/menu", async (req, res) => {
    try {
        const dish = parseDish(req.body);
        if (dish.error) return res.status(400).json({ error: dish.error });

        const [result] = await app.locals.pool.query(
            `INSERT INTO dishes (name, category, price, description, is_available)
       VALUES (?, ?, ?, ?, ?)`,
            dish.values
        );

        const [rows] = await app.locals.pool.query("SELECT * FROM dishes WHERE id = ?", [result.insertId]);

        return res.status(201).json(rows[0]);
    } catch (err) {
        reportError("POST /api/menu", err);
        return res.status(500).json({ error: "Failed to create dish in database" });
    }
});

// PUT /api/menu/:id — Update dish details or availability (e.g., sold out)
app.put("/api/menu/:id", async (req, res) => {
    try {
        const dishId = positiveInt(req.params.id);
        if (!dishId) {
            return res.status(400).json({ error: "Invalid dish ID" });
        }

        const [existingRows] = await app.locals.pool.query("SELECT * FROM dishes WHERE id = ?", [dishId]);
        if (existingRows.length === 0) {
            return res.status(404).json({ error: "Dish not found" });
        }

        const dish = parseDish(req.body, existingRows[0]);
        if (dish.error) return res.status(400).json({ error: dish.error });

        await app.locals.pool.query(
            `UPDATE dishes
       SET name = ?, category = ?, price = ?, description = ?, is_available = ?
       WHERE id = ?`,
            [...dish.values, dishId]
        );

        const [updatedRows] = await app.locals.pool.query("SELECT * FROM dishes WHERE id = ?", [dishId]);
        return res.status(200).json(updatedRows[0]);
    } catch (err) {
        reportError("PUT /api/menu/:id", err);
        return res.status(500).json({ error: "Failed to update dish in database" });
    }
});

// DELETE /api/menu/:id — Remove a dish from MySQL
app.delete("/api/menu/:id", async (req, res) => {
    try {
        const dishId = positiveInt(req.params.id);
        if (!dishId) {
            return res.status(400).json({ error: "Invalid dish ID" });
        }

        const [result] = await app.locals.pool.query("DELETE FROM dishes WHERE id = ?", [dishId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Dish not found" });
        }

        return res.status(200).json({ message: "Dish deleted", id: dishId });
    } catch (err) {
        reportError("DELETE /api/menu/:id", err);
        if (err.code === "ER_ROW_IS_REFERENCED_2") {
            return res.status(409).json({
                error: "Cannot delete dish because it appears in existing orders. Mark it unavailable instead.",
            });
        }
        return res.status(500).json({ error: "Failed to delete dish from database" });
    }
});

// GET /api/orders — Fetch all orders newest first with nested order items
app.get("/api/orders", async (req, res) => {
    try {
        const [orders] = await app.locals.pool.query(
            `SELECT id, customer_name, total_amount, status, created_at
       FROM orders
       ORDER BY id DESC`
        );

        if (orders.length === 0) {
            return res.status(200).json([]);
        }

        const orderIds = orders.map((o) => o.id);
        const [items] = await app.locals.pool.query(
            `SELECT id, order_id, dish_id, dish_name_snapshot, unit_price, quantity
       FROM order_items
       WHERE order_id IN (?)
       ORDER BY id ASC`,
            [orderIds]
        );

        const itemsByOrderId = new Map();
        for (const item of items) {
            if (!itemsByOrderId.has(item.order_id)) {
                itemsByOrderId.set(item.order_id, []);
            }
            itemsByOrderId.get(item.order_id).push(item);
        }

        const formattedOrders = orders.map((order) => ({
            ...order,
            items: itemsByOrderId.get(order.id) || [],
        }));

        return res.status(200).json(formattedOrders);
    } catch (err) {
        reportError("GET /api/orders", err);
        return res.status(500).json({ error: "Failed to load orders from database" });
    }
});

// PUT /api/orders/:id/status — Toggle or set order status ('pending' | 'delivered')
app.put("/api/orders/:id/status", async (req, res) => {
    try {
        const orderId = positiveInt(req.params.id);
        if (!orderId) {
            return res.status(400).json({ error: "Invalid order ID" });
        }

        const allowedStatuses = ["pending", "delivered"];
        const nextStatus = typeof req.body.status === "string" ? req.body.status.toLowerCase().trim() : "";

        if (!allowedStatuses.includes(nextStatus)) {
            return res.status(400).json({
                error: "Invalid status. Allowed values: 'pending' or 'delivered'",
            });
        }

        const [result] = await app.locals.pool.query(
            "UPDATE orders SET status = ? WHERE id = ?",
            [nextStatus, orderId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Order not found" });
        }

        const [updatedRows] = await app.locals.pool.query(
            "SELECT id, customer_name, total_amount, status, created_at FROM orders WHERE id = ?",
            [orderId]
        );

        return res.status(200).json(updatedRows[0]);
    } catch (err) {
        reportError("PUT /api/orders/:id/status", err);
        return res.status(500).json({ error: "Failed to update order status" });
    }
});

app.use("/api", (req, res) => {
    res.status(404).json({ error: "API route not found" });
});

app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.status >= 400 && err.status < 500) {
        const message = err.type === "entity.parse.failed" ? "Malformed JSON" : "Invalid request";
        return res.status(err.status).json({ error: message });
    }
    reportError("API error", err);
    res.status(500).json({ error: "Unexpected server error" });
});

if (require.main === module) {
    require("dotenv").config({ path: require("node:path").join(__dirname, ".env"), quiet: true });
    const port = positiveInt(process.env.PORT || 4000);
    const dbPort = positiveInt(process.env.DB_PORT || 3306);
    if (!port || port > 65535 || !dbPort || dbPort > 65535) {
        throw new Error("PORT and DB_PORT must be between 1 and 65535");
    }
    app.locals.pool = require("./db");
    app.listen(port, () => console.log("Server running on http://localhost:" + port));
}

module.exports = app;
