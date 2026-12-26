// Existing signed INT and DECIMAL(10,2) limits. Accept numeric form strings,
// but never let booleans, arrays or objects turn into IDs or prices.
const MAX_CENTS = 9999999999;

function positiveInt(value) {
    if (typeof value === "string" && /^\d+$/.test(value.trim())) {
        value = Number(value);
    }
    return Number.isInteger(value) && value > 0 && value <= 2147483647 ? value : null;
}

function priceCents(value) {
    if (typeof value !== "number" && typeof value !== "string") return null;
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value).trim());
    if (!match) return null;
    const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
    return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

function availability(value) {
    if ([true, 1, "1", "true"].includes(value)) return 1;
    if ([false, 0, "0", "false"].includes(value)) return 0;
    return null;
}

function validText(value, max) {
    return typeof value === "string" && value.trim() !== "" && [...value.trim()].length <= max;
}

function parseDish(body, current = {}) {
    const {
        name = current.name,
        category = current.category,
        price = current.price,
        description = current.description,
        is_available = current.is_available ?? true,
    } = body;

    if (!validText(name, 120)) return { error: "Dish name must be 1 to 120 characters" };
    if (!validText(category, 60)) return { error: "Category must be 1 to 60 characters" };
    if (description != null && (typeof description !== "string" || [...description.trim()].length > 255)) {
        return { error: "Description must be at most 255 characters" };
    }
    const cents = priceCents(price);
    if (cents === null) return { error: "Enter a positive price with at most two decimal places" };
    const flag = availability(is_available);
    if (flag === null) return { error: "Invalid availability" };

    return { values: [name.trim(), category.trim(), cents / 100, description?.trim() ?? "", flag] };
}

function parseOrder(body) {
    if (!validText(body.customer_name, 120)) return { error: "Customer name must be 1 to 120 characters" };
    if (!Array.isArray(body.items) || !body.items.length) {
        return { error: "Order must contain at least one item" };
    }
    const items = [];
    for (const item of body.items) {
        const dishId = positiveInt(item?.dish_id ?? item?.id);
        const qty = positiveInt(item?.quantity === undefined ? 1 : item.quantity);
        if (!dishId || !qty) return { error: "Invalid item data in order" };
        items.push({ dishId, qty });
    }
    return { name: body.customer_name.trim(), items };
}

module.exports = { MAX_CENTS, positiveInt, priceCents, availability, parseDish, parseOrder };
