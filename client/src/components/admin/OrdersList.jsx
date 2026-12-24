import React from 'react';

export default function OrdersList({ apiUrl, orders, onOrderUpdated, onError }) {
  const toggleStatus = async (order) => {
    const newStatus = order.status === 'delivered' ? 'pending' : 'delivered';
    onError('');
    try {
      const res = await fetch(`${apiUrl}/api/orders/${order.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to update order status.');
      }

      if (onOrderUpdated) onOrderUpdated();
    } catch (err) {
      onError(`Status Update Failed: ${err.message}`);
    }
  };

  return (
    <div style={{ backgroundColor: '#fff', border: '1px solid #ddd', borderRadius: '10px', padding: '20px', overflowX: 'auto' }}>
      <h2 style={{ marginTop: 0, color: '#2b2b2b' }}>Incoming Orders (Newest First)</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #eee' }}>
            <th style={thStyle}>Order ID</th>
            <th style={thStyle}>Customer</th>
            <th style={thStyle}>Date / Time</th>
            <th style={thStyle}>Items</th>
            <th style={thStyle}>Total (Rs.)</th>
            <th style={thStyle}>Status (Click to Toggle)</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const isDelivered = order.status === 'delivered';
            return (
              <tr key={order.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                <td style={tdStyle}><strong>#{order.id}</strong></td>
                <td style={tdStyle}>{order.customer_name}</td>
                <td style={tdStyle}>
                  {order.created_at ? new Date(order.created_at).toLocaleString() : '—'}
                </td>
                <td style={tdStyle}>
                  {Array.isArray(order.items) && order.items.length > 0
                    ? order.items.map((item) => (
                        <div key={item.id}>
                          {item.dish_name_snapshot} × {item.quantity}{' '}
                          <span style={{ color: '#777', fontSize: '12px' }}>
                            (Rs. {Number(item.unit_price).toLocaleString()})
                          </span>
                        </div>
                      ))
                    : '—'}
                </td>
                <td style={tdStyle}>
                  <strong>Rs. {Number(order.total_amount).toLocaleString()}</strong>
                </td>
                <td style={tdStyle}>
                  <button
                    onClick={() => toggleStatus(order)}
                    style={{
                      border: 'none',
                      padding: '6px 14px',
                      borderRadius: '14px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      textTransform: 'uppercase',
                      backgroundColor: isDelivered ? '#d4edda' : '#fff3cd',
                      color: isDelivered ? '#155724' : '#856404',
                    }}
                  >
                    {isDelivered ? 'delivered' : 'pending'}
                  </button>
                </td>
              </tr>
            );
          })}
          {orders.length === 0 && (
            <tr>
              <td colSpan="6" style={{ padding: '16px', textAlign: 'center', color: '#777' }}>
                No orders placed yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const thStyle = { padding: '10px 8px', fontSize: '14px', color: '#555' };
const tdStyle = { padding: '10px 8px', fontSize: '14px', verticalAlign: 'top' };