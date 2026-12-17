const express = require("express");
const cors = require("cors");
require("dotenv").config();
const pool = require("./db");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// GET /api/menu - all dishes from MySQL
app.get("/api/menu", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT id, name, category, price, description, is_available FROM dishes ORDER BY id ASC"
        );
        res.json(rows);
    } catch (err) {
        console.error("GET /api/menu error:", err.message);
        res.status(500).json({ error: "Failed to load menu from database" });
    }
});

// GET /api/menu/:id - single dish or 404
app.get("/api/menu/:id", async (req, res) => {
    const dishId = Number(req.params.id);
    if (!Number.isInteger(dishId) || dishId <= 0) {
        return res.status(404).json({ error: "Dish not found" });
    }

    try {
        const [rows] = await pool.query(
            "SELECT id, name, category, price, description, is_available FROM dishes WHERE id = ?",
            [dishId]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: "Dish not found" });
        }
        res.json(rows[0]);
    } catch (err) {
        console.error("GET /api/menu/:id error:", err.message);
        res.status(500).json({ error: "Failed to fetch dish from database" });
    }
});

// POST /api/orders - save order + items in a transaction and return orderId
app.post("/api/orders", async (req, res) => {
    const { customer_name, items } = req.body || {};

    if (!customer_name || typeof customer_name !== "string" || !customer_name.trim()) {
        return res.status(400).json({ error: "Customer name is required" });
    }

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "Order must contain at least one item" });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        let calculatedTotal = 0;
        const normalizedItems = [];

        for (const item of items) {
            const dishId = Number(item.dish_id ?? item.id);
            const qty = Number(item.quantity ?? 1);

            if (!Number.isInteger(dishId) || dishId <= 0 || !Number.isInteger(qty) || qty <= 0) {
                await connection.rollback();
                return res.status(400).json({ error: "Invalid item data in order" });
            }

            const [dishRows] = await connection.query(
                "SELECT id, name, price, is_available FROM dishes WHERE id = ?",
                [dishId]
            );

            if (dishRows.length === 0) {
                await connection.rollback();
                return res.status(404).json({ error: `Dish with id ${dishId} not found` });
            }

            const dish = dishRows[0];
            if (!dish.is_available) {
                await connection.rollback();
                return res.status(400).json({ error: `${dish.name} is currently sold out` });
            }

            const lineTotal = Number(dish.price) * qty;
            calculatedTotal += lineTotal;

            normalizedItems.push({
                dish_id: dish.id,
                dish_name_snapshot: dish.name,
                unit_price: Number(dish.price),
                quantity: qty,
            });
        }

        const [orderResult] = await connection.query(
            "INSERT INTO orders (customer_name, total_amount, status) VALUES (?, ?, 'pending')",
            [customer_name.trim(), calculatedTotal]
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
        console.error("POST /api/orders error:", err.message);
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
        const { name, category, price, description = "", is_available = true } = req.body;

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ error: "Dish name is required" });
        }
        if (!category || typeof category !== "string" || !category.trim()) {
            return res.status(400).json({ error: "Category is required" });
        }

        const numericPrice = Number(price);
        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
            return res.status(400).json({ error: "Valid positive price is required" });
        }

        const availableFlag = Boolean(is_available) ? 1 : 0;

        const [result] = await pool.query(
            `INSERT INTO dishes (name, category, price, description, is_available)
       VALUES (?, ?, ?, ?, ?)`,
            [name.trim(), category.trim(), numericPrice, String(description ?? "").trim(), availableFlag]
        );

        const [rows] = await pool.query("SELECT * FROM dishes WHERE id = ?", [result.insertId]);

        return res.status(201).json(rows[0]);
    } catch (err) {
        console.error("POST /api/menu error:", err.message);
        return res.status(500).json({ error: "Failed to create dish in database" });
    }
});

// PUT /api/menu/:id — Update dish details or availability (e.g., sold out)
app.put("/api/menu/:id", async (req, res) => {
    try {
        const dishId = Number(req.params.id);
        if (!Number.isInteger(dishId) || dishId <= 0) {
            return res.status(400).json({ error: "Invalid dish ID" });
        }

        const [existingRows] = await pool.query("SELECT * FROM dishes WHERE id = ?", [dishId]);
        if (existingRows.length === 0) {
            return res.status(404).json({ error: "Dish not found" });
        }

        const current = existingRows[0];
        const {
            name = current.name,
            category = current.category,
            price = current.price,
            description = current.description,
            is_available = current.is_available,
        } = req.body;

        if (!String(name).trim()) {
            return res.status(400).json({ error: "Dish name cannot be empty" });
        }
        if (!String(category).trim()) {
            return res.status(400).json({ error: "Category cannot be empty" });
        }

        const numericPrice = Number(price);
        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
            return res.status(400).json({ error: "Valid positive price is required" });
        }

        const availableFlag =
            typeof is_available === "boolean"
                ? is_available
                    ? 1
                    : 0
                : Number(is_available) === 1 || is_available === "true"
                    ? 1
                    : 0;

        await pool.query(
            `UPDATE dishes
       SET name = ?, category = ?, price = ?, description = ?, is_available = ?
       WHERE id = ?`,
            [String(name).trim(), String(category).trim(), numericPrice, String(description ?? "").trim(), availableFlag, dishId]
        );

        const [updatedRows] = await pool.query("SELECT * FROM dishes WHERE id = ?", [dishId]);
        return res.status(200).json(updatedRows[0]);
    } catch (err) {
        console.error("PUT /api/menu/:id error:", err.message);
        return res.status(500).json({ error: "Failed to update dish in database" });
    }
});

// DELETE /api/menu/:id — Remove a dish from MySQL
app.delete("/api/menu/:id", async (req, res) => {
    try {
        const dishId = Number(req.params.id);
        if (!Number.isInteger(dishId) || dishId <= 0) {
            return res.status(400).json({ error: "Invalid dish ID" });
        }

        const [result] = await pool.query("DELETE FROM dishes WHERE id = ?", [dishId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Dish not found" });
        }

        return res.status(200).json({ message: "Dish deleted", id: dishId });
    } catch (err) {
        console.error("DELETE /api/menu/:id error:", err.message);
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
        const [orders] = await pool.query(
            `SELECT id, customer_name, total_amount, status, created_at
       FROM orders
       ORDER BY id DESC`
        );

        if (orders.length === 0) {
            return res.status(200).json([]);
        }

        const orderIds = orders.map((o) => o.id);
        const [items] = await pool.query(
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
        console.error("GET /api/orders error:", err.message);
        return res.status(500).json({ error: "Failed to load orders from database" });
    }
});

// PUT /api/orders/:id/status — Toggle or set order status ('pending' | 'delivered')
app.put("/api/orders/:id/status", async (req, res) => {
    try {
        const orderId = Number(req.params.id);
        if (!Number.isInteger(orderId) || orderId <= 0) {
            return res.status(400).json({ error: "Invalid order ID" });
        }

        const allowedStatuses = ["pending", "delivered"];
        const nextStatus = String(req.body.status || "").toLowerCase().trim();

        if (!allowedStatuses.includes(nextStatus)) {
            return res.status(400).json({
                error: "Invalid status. Allowed values: 'pending' or 'delivered'",
            });
        }

        const [result] = await pool.query(
            "UPDATE orders SET status = ? WHERE id = ?",
            [nextStatus, orderId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Order not found" });
        }

        const [updatedRows] = await pool.query(
            "SELECT id, customer_name, total_amount, status, created_at FROM orders WHERE id = ?",
            [orderId]
        );

        return res.status(200).json(updatedRows[0]);
    } catch (err) {
        console.error("PUT /api/orders/:id/status error:", err.message);
        return res.status(500).json({ error: "Failed to update order status" });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});