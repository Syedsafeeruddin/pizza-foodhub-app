import React, { useState } from 'react';

export default function MenuManageTable({ apiUrl, dishes, onMenuChanged, onError }) {
  const [editingId, setEditingId] = useState(null);
  const [editPrice, setEditPrice] = useState('');
  const [editAvailable, setEditAvailable] = useState(true);

  const startEdit = (dish) => {
    setEditingId(dish.id);
    setEditPrice(dish.price);
    setEditAvailable(Boolean(dish.is_available));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditPrice('');
  };

  const saveEdit = async (id) => {
    if (!editPrice || Number(editPrice) <= 0) {
      onError('Price must be a positive number.');
      return;
    }

    onError('');
    try {
      const res = await fetch(`${apiUrl}/api/menu/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price: Number(editPrice),
          is_available: editAvailable,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to update dish.');
      }

      setEditingId(null);
      if (onMenuChanged) onMenuChanged();
    } catch (err) {
      onError(`Update Failed: ${err.message}`);
    }
  };

  const handleDelete = async (dish) => {
    const confirmed = window.confirm(`Are you sure you want to delete "${dish.name}"?`);
    if (!confirmed) return;

    onError('');
    try {
      const res = await fetch(`${apiUrl}/api/menu/${dish.id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        // 409 Conflict (dish already in orders) ka exact message backend se aa jayega
        throw new Error(data.error || 'Failed to delete dish.');
      }

      if (onMenuChanged) onMenuChanged();
    } catch (err) {
      onError(`Delete Failed: ${err.message}`);
    }
  };

  return (
    <div style={{ backgroundColor: '#fff', border: '1px solid #ddd', borderRadius: '10px', padding: '20px', marginBottom: '28px', overflowX: 'auto' }}>
      <h2 style={{ marginTop: 0, color: '#2b2b2b' }}>Manage Menu Items</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #eee' }}>
            <th style={thStyle}>Dish Name</th>
            <th style={thStyle}>Category</th>
            <th style={thStyle}>Price (Rs.)</th>
            <th style={thStyle}>Status</th>
            <th style={thStyle}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {dishes.map((dish) => {
            const isEditing = editingId === dish.id;
            const isAvailable = Boolean(dish.is_available);

            return (
              <tr key={dish.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                <td style={tdStyle}>
                  <strong>{dish.name}</strong>
                  {dish.description && (
                    <div style={{ fontSize: '12px', color: '#666' }}>{dish.description}</div>
                  )}
                </td>
                <td style={tdStyle}>{dish.category}</td>
                <td style={tdStyle}>
                  {isEditing ? (
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                      style={{ width: '90px', padding: '4px 6px' }}
                    />
                  ) : (
                    `Rs. ${Number(dish.price).toLocaleString()}`
                  )}
                </td>
                <td style={tdStyle}>
                  {isEditing ? (
                    <select
                      value={editAvailable ? '1' : '0'}
                      onChange={(e) => setEditAvailable(e.target.value === '1')}
                      style={{ padding: '4px 6px' }}
                    >
                      <option value="1">Available</option>
                      <option value="0">Sold out</option>
                    </select>
                  ) : (
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: '12px',
                        fontSize: '12px',
                        fontWeight: '600',
                        backgroundColor: isAvailable ? '#e6f4ea' : '#fdecea',
                        color: isAvailable ? '#1e7e34' : '#b71c1c',
                      }}
                    >
                      {isAvailable ? 'Available' : 'Sold out'}
                    </span>
                  )}
                </td>
                <td style={tdStyle}>
                  {isEditing ? (
                    <>
                      <button onClick={() => saveEdit(dish.id)} style={{ ...btnStyle, backgroundColor: '#1e7e34' }}>
                        Save
                      </button>
                      <button onClick={cancelEdit} style={{ ...btnStyle, backgroundColor: '#6c757d', marginLeft: '6px' }}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => startEdit(dish)} style={{ ...btnStyle, backgroundColor: '#005f73' }}>
                        Edit
                      </button>
                      <button onClick={() => handleDelete(dish)} style={{ ...btnStyle, backgroundColor: '#b71c1c', marginLeft: '6px' }}>
                        Delete
                      </button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
          {dishes.length === 0 && (
            <tr>
              <td colSpan="5" style={{ padding: '16px', textAlign: 'center', color: '#777' }}>
                No dishes found in database.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const thStyle = { padding: '10px 8px', fontSize: '14px', color: '#555' };
const tdStyle = { padding: '10px 8px', fontSize: '14px', verticalAlign: 'middle' };
const btnStyle = { color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '5px', cursor: 'pointer', fontSize: '13px' };