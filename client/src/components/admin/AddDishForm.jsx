import React, { useState } from 'react';

export default function AddDishForm({ apiUrl, onDishAdded, onError }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Classic Pizzas');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !category.trim() || !price || Number(price) <= 0) {
      onError('Please enter a valid dish name, category, and positive price.');
      return;
    }

    setSubmitting(true);
    onError('');
    try {
      const res = await fetch(`${apiUrl}/api/menu`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          category: category.trim(),
          price: Number(price),
          description: description.trim(),
          is_available: true,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to add dish.');
      }

      setName('');
      setPrice('');
      setDescription('');
      if (onDishAdded) onDishAdded();
    } catch (err) {
      onError(`Add Dish Failed: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ backgroundColor: '#fff', border: '1px solid #ddd', borderRadius: '10px', padding: '20px', marginBottom: '28px' }}>
      <h2 style={{ marginTop: 0, color: '#2b2b2b' }}>Add New Menu Item</h2>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'flex-end' }}>
        <div style={{ flex: '1.5', minWidth: '180px' }}>
          <label style={labelStyle}>Dish Name</label>
          <input
            type="text"
            placeholder="e.g., Fajita Sicilian"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={inputStyle}
          />
        </div>

        <div style={{ flex: '1.3', minWidth: '160px' }}>
          <label style={labelStyle}>Category</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={inputStyle}>
            <option value="Classic Pizzas">Classic Pizzas</option>
            <option value="Spicy & BBQ">Spicy & BBQ</option>
            <option value="Gourmet & Specialty">Gourmet & Specialty</option>
            <option value="Sides & Crusts">Sides & Crusts</option>
          </select>
        </div>

        <div style={{ flex: '0.8', minWidth: '110px' }}>
          <label style={labelStyle}>Price (Rs.)</label>
          <input
            type="number"
            min="1"
            step="0.01"
            placeholder="1450"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
            style={inputStyle}
          />
        </div>

        <div style={{ flex: '2', minWidth: '220px' }}>
          <label style={labelStyle}>Description (Optional)</label>
          <input
            type="text"
            placeholder="Short description of ingredients"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            style={inputStyle}
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          style={{
            backgroundColor: '#9b2226',
            color: '#fff',
            border: 'none',
            padding: '10px 20px',
            borderRadius: '6px',
            cursor: submitting ? 'not-allowed' : 'pointer',
            fontWeight: '600',
          }}
        >
          {submitting ? 'Adding...' : 'Add Dish'}
        </button>
      </form>
    </div>
  );
}

const labelStyle = { display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '4px' };
const inputStyle = { width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #ccc', boxSizing: 'border-box' };