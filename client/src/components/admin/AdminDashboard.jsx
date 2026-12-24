import React, { useState, useEffect, useCallback } from 'react';
import AddDishForm from './AddDishForm';
import MenuManageTable from './MenuManageTable';
import OrdersList from './OrdersList';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export default function AdminDashboard({ onMenuUpdated }) {
  const [dishes, setDishes] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [menuRes, ordersRes] = await Promise.all([
        fetch(`${API_URL}/api/menu`),
        fetch(`${API_URL}/api/orders`),
      ]);

      if (!menuRes.ok || !ordersRes.ok) {
        throw new Error('Server responded with an error while fetching admin data.');
      }

      const menuData = await menuRes.json();
      const ordersData = await ordersRes.json();

      setDishes(Array.isArray(menuData) ? menuData : []);
      setOrders(Array.isArray(ordersData) ? ordersData : []);

      // User Portal ke menu ko sync rakhne ke liye callback
      if (onMenuUpdated) onMenuUpdated();
    } catch (err) {
      setError('Database or Backend server is unavailable. Please check if Express & MySQL are running.');
    } finally {
      setLoading(false);
    }
  }, [onMenuUpdated]);

  useEffect(() => {
    fetchAdminData();
  }, [fetchAdminData]);

  // Live KPI Metrics (backend ke exact column 'total_amount' se)
  const totalDishes = dishes.length;
  const totalOrders = orders.length;
  const totalRevenue = orders.reduce(
    (sum, order) => sum + Number(order.total_amount || 0),
    0
  );

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '24px', color: '#2b2b2b' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1 style={{ margin: 0, color: '#9b2226' }}>Admin Portal & Operations</h1>
        <button
          onClick={fetchAdminData}
          style={{
            backgroundColor: '#2b2b2b',
            color: '#fff',
            border: 'none',
            padding: '8px 16px',
            borderRadius: '6px',
            cursor: 'pointer',
          }}
        >
          Refresh Data
        </button>
      </div>

      {/* Fault Tolerance Error Banner */}
      {error && (
        <div
          style={{
            backgroundColor: '#fdecea',
            color: '#b71c1c',
            border: '1px solid #f5c6cb',
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '20px',
            fontWeight: '500',
          }}
        >
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
          marginBottom: '28px',
        }}
      >
        <div style={cardStyle}>
          <p style={cardLabelStyle}>Total Dishes</p>
          <h2 style={cardValueStyle}>{totalDishes}</h2>
        </div>
        <div style={cardStyle}>
          <p style={cardLabelStyle}>Total Orders</p>
          <h2 style={cardValueStyle}>{totalOrders}</h2>
        </div>
        <div style={cardStyle}>
          <p style={cardLabelStyle}>Total Revenue</p>
          <h2 style={cardValueStyle}>Rs. {totalRevenue.toLocaleString()}</h2>
        </div>
      </div>

      {loading && <p>Loading live dashboard data...</p>}

      {/* Add Dish Form */}
      <AddDishForm apiUrl={API_URL} onDishAdded={fetchAdminData} onError={setError} />

      {/* Menu CRUD Table */}
      <MenuManageTable
        apiUrl={API_URL}
        dishes={dishes}
        onMenuChanged={fetchAdminData}
        onError={setError}
      />

      {/* Orders Feed + Bonus Status Toggle */}
      <OrdersList
        apiUrl={API_URL}
        orders={orders}
        onOrderUpdated={fetchAdminData}
        onError={setError}
      />
    </div>
  );
}

const cardStyle = {
  backgroundColor: '#fff8f0',
  border: '1px solid #e0c9b1',
  borderRadius: '10px',
  padding: '18px 20px',
};

const cardLabelStyle = {
  margin: '0 0 8px 0',
  fontSize: '14px',
  color: '#6b4f4f',
  fontWeight: '600',
};

const cardValueStyle = {
  margin: 0,
  fontSize: '26px',
  color: '#9b2226',
};