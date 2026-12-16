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

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});