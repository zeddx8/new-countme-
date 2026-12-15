import React, { useState, useEffect } from 'react';
import { Plus, Edit2 } from 'lucide-react';
import api from '../../lib/api';

interface HodOption {
  id: string;
  name: string;
  email: string;
  status: string;
  department_id: string | null;
}

interface Department {
  id: string;
  name: string;
  hod?: { id: string; name: string };
  courses_count: number;
}

export default function DepartmentsTab() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [hodOptions, setHodOptions] = useState<HodOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [formData, setFormData] = useState({ name: '', hod_id: '' });
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const fetchDepartments = async () => {
    setLoading(true);
    try {
      const [deptRes, hodRes] = await Promise.all([
        api.get('/admin/departments'),
        api.get('/admin/users', { params: { role: 'HOD', limit: 500 } }),
      ]);
      setDepartments(deptRes.data);
      setHodOptions(hodRes.data.filter((u: HodOption) => u.status === 'ACTIVE'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchDepartments(); }, []);

  const openAddModal = () => {
    setErrorMessage('');
    setEditingDept(null);
    setFormData({ name: '', hod_id: '' });
    setIsModalOpen(true);
  };

  const openEditModal = (dept: Department) => {
    setErrorMessage('');
    setEditingDept(dept);
    setFormData({ name: dept.name, hod_id: dept.hod?.id || '' });
    setIsModalOpen(true);
  };

  const availableHods = hodOptions.filter(
    (hod) => !hod.department_id || (editingDept && hod.department_id === editingDept.id),
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage('');
    const payload = {
      name: formData.name,
      hod_id: formData.hod_id || null,
    };
    try {
      if (editingDept) {
        await api.patch(`/admin/departments/${editingDept.id}`, payload);
      } else {
        await api.post('/admin/departments', payload);
      }
      setIsModalOpen(false);
      setFormData({ name: '', hod_id: '' });
      fetchDepartments();
    } catch (e: any) {
      setErrorMessage(e.response?.data?.message || 'Error saving department');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h4 style={{ fontWeight: 700 }}>Departments</h4>
        <button 
          onClick={openAddModal}
          className="btn btn-primary" 
          style={{ padding: '0 1.5rem', height: '40px', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
        >
          <Plus size={18} /> Add Department
        </button>
      </div>
      
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Department Name</th>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>HOD</th>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Courses</th>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} style={{ textAlign: 'center', padding: '2rem' }}>Loading departments...</td></tr>
            ) : departments.length === 0 ? (
              <tr><td colSpan={4} style={{ textAlign: 'center', padding: '2rem' }}>No departments found.</td></tr>
            ) : (
              departments.map(d => (
                <tr key={d.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '1rem 1.5rem', fontWeight: 600 }}>{d.name}</td>
                  <td style={{ padding: '1rem 1.5rem', color: 'var(--text-secondary)' }}>{d.hod?.name || '—'}</td>
                  <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>{d.courses_count}</td>
                  <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                    <button onClick={() => openEditModal(d)} style={{ padding: '0.25rem', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }} title="Edit">
                      <Edit2 size={16} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h3 style={{ fontWeight: 700, fontSize: '1.25rem' }}>{editingDept ? 'Edit Department' : 'Add New Department'}</h3>
              <button onClick={() => setIsModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>✕</button>
            </div>
            
            <form onSubmit={handleSave}>
              {errorMessage && (
                <div role="alert" style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  {errorMessage}
                </div>
              )}
              <div style={{ marginBottom: '1.25rem' }}>
                <label className="input-label" htmlFor="department-name">Department Name</label>
                <input 
                  id="department-name"
                  type="text" 
                  className="input-field" 
                  required 
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  placeholder="e.g. Computer Science"
                />
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label className="input-label" htmlFor="department-hod">Head of Department (HOD)</label>
                <select
                  id="department-hod"
                  className="input-field"
                  style={{ appearance: 'auto', cursor: 'pointer' }}
                  value={formData.hod_id}
                  onChange={(e) => setFormData({ ...formData, hod_id: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {availableHods.map((hod) => (
                    <option key={hod.id} value={hod.id}>
                      {hod.name} ({hod.email})
                    </option>
                  ))}
                </select>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                  Only active HODs without another department assignment appear here.
                </p>
              </div>
              
              <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn" style={{ flex: 1, backgroundColor: '#F1F5F9', color: 'var(--text-primary)' }}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn btn-primary" style={{ flex: 1 }}>
                  {saving ? 'Saving...' : 'Save Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
