CREATE DATABASE IF NOT EXISTS foodhub;
USE foodhub;

DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS dishes;

CREATE TABLE dishes (
    name VARCHAR(120) NOT NULL,
    id INT AUTO_INCREMENT PRIMARY KEY,
    category VARCHAR(60) NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    description VARCHAR(255) DEFAULT '',
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE orders (
    customer_name VARCHAR(120) NOT NULL,
    id INT AUTO_INCREMENT PRIMARY KEY,
    total_amount DECIMAL(10, 2) NOT NULL,
    status ENUM('pending', 'delivered') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    dish_id INT NOT NULL,
    dish_name_snapshot VARCHAR(120) NOT NULL,
    unit_price DECIMAL(10, 2) NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE RESTRICT
);

INSERT INTO dishes (name, category, price, description, is_available) VALUES
    ('Classic Margherita', 'Classic Pizzas', 1250.00, 'San Marzano tomato base, fresh mozzarella, and basil', TRUE),
    ('Pepperoni Feast', 'Classic Pizzas', 1550.00, 'Crispy beef pepperoni over melted mozzarella and herb sauce', TRUE),
    ('Smoky BBQ Chicken', 'Spicy & BBQ', 1650.00, 'Chargrilled chicken chunks, red onions, and smoky BBQ drizzle', TRUE),
    ('Jalapeno Fiery Tikka', 'Spicy & BBQ', 1600.00, 'Spiced chicken tikka, pickled jalapenos, and capsicum', TRUE),
    ('Truffle Mushroom & Olive', 'Gourmet & Specialty', 1790.00, 'Sauteed mushrooms, black olives, mozzarella, and truffle aroma', TRUE),
    ('Four Cheese Bianca', 'Gourmet & Specialty', 1850.00, 'Mozzarella, cheddar, parmesan, and cream cheese white base', TRUE),
    ('Cheesy Garlic Breadsticks', 'Sides & Crusts', 650.00, 'Oven-baked crust strips brushed with garlic herb butter', TRUE),
    ('Stuffed Crust Dip Duo', 'Sides & Crusts', 550.00, 'Crispy crust bites served with marinara and ranch dips', TRUE);