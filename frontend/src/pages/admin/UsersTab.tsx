import React, { useState, useEffect } from 'react';
import { Search, Filter, Plus, Edit2, Shield, UserX, UserCheck, BookOpen, Users, Eye, EyeOff, ArrowRight } from 'lucide-react';
import api from '../../lib/api';
import PaginationBar from '../../components/PaginationBar';

const PAGE_SIZE = 100;

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  created_at: string;
  department?: { id: string; name: string } | null;
}

interface AssignableCourse {
  id: string;
  course_code: string;
  course_name: string;
  level: number;
  semester: number;
}

const COURSES_PER_PAGE = 4;

const currentAcademicYear = () => {
  const year = new Date().getFullYear();
  return `${year}/${year + 1}`;
};

interface UsersTabProps {
  onNavigateToCourses?: () => void;
}

export default function UsersTab({ onNavigateToCourses }: UsersTabProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [statusError, setStatusError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  
  const isSuperAdmin = sessionStorage.getItem('role') === 'SUPER_ADMIN';
  const currentUserId = sessionStorage.getItem('userId');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    role: isSuperAdmin ? 'HOD' : 'LECTURER',
    password: '',
    department_id: '',
    course_ids: [] as string[],
    academic_year: currentAcademicYear(),
  });
  const [saving, setSaving] = useState(false);
  const [departments, setDepartments] = useState<{id: string, name: string}[]>([]);
  const [availableCourses, setAvailableCourses] = useState<AssignableCourse[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [formStep, setFormStep] = useState(1);
  const [coursePage, setCoursePage] = useState(0);
  const [courseSearch, setCourseSearch] = useState('');

  const filteredCourses = availableCourses.filter((course) => {
    const query = courseSearch.trim().toLowerCase();
    return !query
      || course.course_code.toLowerCase().includes(query)
      || course.course_name.toLowerCase().includes(query)
      || String(course.level).includes(query);
  });
  const coursePageCount = Math.ceil(filteredCourses.length / COURSES_PER_PAGE);
  const pageCourses = filteredCourses.slice(
    coursePage * COURSES_PER_PAGE,
    (coursePage + 1) * COURSES_PER_PAGE,
  );
  const fetchUsers = async (targetPage = page) => {
    setLoading(true);
    try {
      const res = await api.get('/admin/users', { params: { search, role: roleFilter, page: targetPage, limit: PAGE_SIZE } });
      setUsers(res.data);
      const totalHeader = Number(res.headers?.['x-total-count']);
      setTotalCount(Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : res.data.length);
    } finally {
      setLoading(false);
    }
  };

  const fetchFormOptions = async () => {
    if (isSuperAdmin) {
      try {
        const res = await api.get('/admin/departments');
        setDepartments(res.data);
      } catch (e) {
        console.error("Error fetching departments", e);
      }
    } else {
      try {
        const res = await api.get('/admin/courses', { params: { limit: 500 } });
        setAvailableCourses(res.data);
      } catch (e) {
        console.error("Error fetching department courses", e);
      }
    }
  };

  useEffect(() => {
    fetchFormOptions();
  }, [isSuperAdmin]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      fetchUsers(page);
    }, 300);
    return () => clearTimeout(delayDebounceFn);
  }, [search, roleFilter, page]);

  const toggleStatus = async (id: string) => {
    setStatusError('');
    try {
      await api.patch(`/admin/users/${id}/toggle-status`);
      fetchUsers(page);
    } catch (e: any) {
      setStatusError(e.response?.data?.message || 'Unable to update user status.');
    }
  };

  const openAddModal = () => {
    setEditingUser(null);
    setFormError('');
    setFormStep(1);
    setCoursePage(0);
    setCourseSearch('');
    setFormData({
      name: '',
      email: '',
      role: isSuperAdmin ? 'HOD' : 'LECTURER',
      password: '',
      department_id: '',
      course_ids: [],
      academic_year: currentAcademicYear(),
    });
    setIsModalOpen(true);
  };

  const openEditModal = (user: User) => {
    setEditingUser(user);
    setFormError('');
    setFormStep(1);
    setFormData({
      name: user.name,
      email: user.email,
      role: user.role,
      password: '',
      department_id: user.department?.id || '',
      course_ids: [],
      academic_year: currentAcademicYear(),
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!editingUser && !isSuperAdmin && formData.role === 'LECTURER' && formStep === 1) {
      setFormStep(2);
      return;
    }
    
    // Validate if HOD needs department
    if (isSuperAdmin && formData.role === 'HOD' && !formData.department_id) {
      setFormError('Please select a department for the HOD.');
      return;
    }
    if (!isSuperAdmin && !editingUser && formData.role === 'LECTURER' && formData.course_ids.length === 0) {
      setFormError('Select at least one course before creating a lecturer.');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        const updates = { name: formData.name, email: formData.email, department_id: formData.department_id };
        await api.patch(`/admin/users/${editingUser.id}`, editingUser.role === 'SUPER_ADMIN' && formData.role === 'SUPER_ADMIN'
          ? updates
          : { ...updates, role: formData.role });
      } else {
        await api.post('/admin/users', formData);
      }
      setIsModalOpen(false);
      fetchUsers();
    } catch (error: any) {
      setFormError(error.response?.data?.message || 'Unable to save this user. Check the details and try again.');
    } finally {
      setSaving(false);
    }
  };

  const getRoleBadge = (role: string) => {
    switch(role) {
      case 'SUPER_ADMIN': return <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: '#475569' }}><Shield size={14} color="var(--primary-color)"/> Super Admin</span>;
      case 'HOD': return <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: '#475569' }}><Shield size={14} color="var(--primary-color)"/> HOD</span>;
      case 'LECTURER': return <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: '#475569' }}><BookOpen size={14} color="var(--text-secondary)"/> Lecturer</span>;
      case 'PARENT': return <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: '#475569' }}><Users size={14} color="var(--text-secondary)"/> Parent</span>;
      default: return null;
    }
  }

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h4 style={{ fontWeight: 700 }}>{isSuperAdmin ? 'Manage Users' : 'Department Lecturers & Staff'}</h4>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
            {isSuperAdmin ? 'Manage all system accounts' : `Staff assigned to ${sessionStorage.getItem('department') ? `${sessionStorage.getItem('department')} Department` : 'your department'}`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minWidth: '250px' }}>
            <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
            <input 
              type="text" 
              placeholder="Search name or email..." 
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="input-field"
              style={{ padding: '0.4rem 1rem 0.4rem 2.5rem', height: '40px', fontSize: '0.875rem' }}
            />
          </div>
          <div style={{ position: 'relative' }}>
            <Filter size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)', pointerEvents: 'none' }} />
            <select 
              value={roleFilter} 
              onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
              className="input-field"
              style={{ padding: '0.4rem 1rem 0.4rem 2.5rem', height: '40px', fontSize: '0.875rem', cursor: 'pointer', appearance: 'auto', minWidth: '150px' }}
            >
              <option value="">All Roles</option>
              {isSuperAdmin && <option value="SUPER_ADMIN">Super Admin</option>}
              {isSuperAdmin && <option value="HOD">HOD</option>}
              {isSuperAdmin && <option value="LECTURER">Lecturer</option>}
              {!isSuperAdmin && <option value="LECTURER">Lecturer</option>}
              {!isSuperAdmin && <option value="PARENT">Parent</option>}
            </select>
          </div>
          <button onClick={openAddModal} className="btn btn-primary" style={{ padding: '0 1.5rem', height: '40px', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Plus size={18} /> Add User
          </button>
        </div>
      </div>
      {statusError && (
        <div role="alert" style={{ margin: '1rem 1.5rem 0', padding: '0.75rem 1rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.85rem' }}>
          {statusError}
        </div>
      )}
      
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Name</th>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Email</th>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Role</th>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Status</th>
              <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem' }}>Loading users...</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem' }}>No users found.</td></tr>
            ) : (
              users.map(u => (
                <tr key={u.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '1rem 1.5rem', fontWeight: 600 }}>{u.name}</td>
                  <td style={{ padding: '1rem 1.5rem', color: 'var(--text-secondary)' }}>{u.email}</td>
                  <td style={{ padding: '1rem 1.5rem' }}>{getRoleBadge(u.role)}</td>
                  <td style={{ padding: '1rem 1.5rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: u.status === 'ACTIVE' ? 'var(--success-color)' : 'var(--text-secondary)' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'currentColor' }}></span>
                      {u.status}
                    </span>
                  </td>
                  <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                      {(u.role !== 'SUPER_ADMIN' || u.id === currentUserId) && (
                        <button
                          onClick={() => openEditModal(u)}
                          style={{ padding: '0.25rem', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                          title="Edit"
                        >
                          <Edit2 size={16} />
                        </button>
                      )}
                      {u.role !== 'SUPER_ADMIN' && u.id !== currentUserId && (
                        <button
                          onClick={() => toggleStatus(u.id)}
                          style={{ padding: '0.25rem', background: 'none', border: 'none', color: u.status === 'ACTIVE' ? 'var(--error-color)' : 'var(--success-color)', cursor: 'pointer' }}
                          title={u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        >
                          {u.status === 'ACTIVE' ? <UserX size={16} /> : <UserCheck size={16} />}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <PaginationBar page={page} pageSize={PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="modal-overlay">
          <div
            className="modal-content user-management-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-modal-title"
          >
            <div className="user-modal-header">
              <div>
                <h3 id="user-modal-title">{editingUser ? 'Edit User' : 'Add New User'}</h3>
                <p>{editingUser ? 'Update account details and access role.' : isSuperAdmin ? 'Create a new account for your institution.' : 'Create a lecturer account and assign their courses.'}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close dialog"
                className="user-modal-close"
              >
                ✕
              </button>
            </div>
            
            <form onSubmit={handleSave}>
              {formError && <div role="alert" className="user-form-error">{formError}</div>}
              {!isSuperAdmin && !editingUser && formData.role === 'LECTURER' && (
                <div className="user-step-indicator" aria-label={`Step ${formStep} of 2`}>
                  <span className={formStep === 1 ? 'active' : 'complete'}>1 <span>Account</span></span>
                  <i />
                  <span className={formStep === 2 ? 'active' : ''}>2 <span>Teaching courses</span></span>
                </div>
              )}
              {(formStep === 1 || isSuperAdmin || editingUser || formData.role !== 'LECTURER') && (
                <div className="user-details-grid">
                  <div className="user-form-field">
                    <label className="input-label" htmlFor="user-full-name">Full name</label>
                    <input
                      id="user-full-name"
                      type="text"
                      className="input-field"
                      required
                      autoComplete="name"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    />
                  </div>
                  <div className="user-form-field">
                    <label className="input-label" htmlFor="user-email-address">Email address</label>
                    <input
                      id="user-email-address"
                      type="email"
                      className="input-field"
                      required
                      autoComplete="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    />
                  </div>
                  <div className="user-form-field">
                    <label className="input-label" htmlFor="user-access-role">Role</label>
                    <select
                      id="user-access-role"
                      className="input-field"
                      style={{ appearance: 'auto', cursor: 'pointer' }}
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    >
                      {editingUser?.role === 'SUPER_ADMIN' && <option value="SUPER_ADMIN" disabled>Super Admin</option>}
                      {isSuperAdmin && <option value="HOD">HOD</option>}
                      {isSuperAdmin && editingUser?.role !== 'SUPER_ADMIN' && <option value="LECTURER">Lecturer</option>}
                      {!isSuperAdmin && <option value="LECTURER">Lecturer</option>}
                      {!isSuperAdmin && <option value="PARENT">Parent</option>}
                    </select>
                  </div>

                  {!editingUser && (
                    <div className="user-form-field">
                      <label className="input-label" htmlFor="user-account-password">Password (minimum 8 characters)</label>
                      <div className="user-password-field">
                        <input
                          id="user-account-password"
                          type={showPassword ? 'text' : 'password'}
                          className="input-field"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={formData.password}
                          onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                          style={{ paddingRight: '2.5rem' }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>
                  )}

                  {isSuperAdmin && formData.role === 'HOD' && (
                    <div className="user-form-field">
                      <label className="input-label" htmlFor="user-department">Assign to department</label>
                      <select
                        id="user-department"
                        className="input-field"
                        style={{ appearance: 'auto', cursor: 'pointer' }}
                        value={formData.department_id}
                        onChange={(e) => setFormData({ ...formData, department_id: e.target.value })}
                        required
                      >
                        <option value="">Select a department</option>
                        {departments.map((department) => (
                          <option key={department.id} value={department.id}>{department.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {!isSuperAdmin && !editingUser && formData.role === 'LECTURER' && formStep === 2 && (
                <div className="user-course-step">
                  <div className="user-course-step-heading">
                    <div>
                      <label className="input-label">Teaching courses</label>
                      <p>Select every course this lecturer will teach.</p>
                    </div>
                    <span>{formData.course_ids.length} selected</span>
                  </div>
                  {availableCourses.length === 0 ? (
                    <div className="user-empty-courses">
                      <BookOpen size={24} />
                      <strong>No courses have been added yet</strong>
                      <span>Add the department courses first, then return here to assign them.</span>
                      {onNavigateToCourses && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setIsModalOpen(false);
                            onNavigateToCourses();
                          }}
                        >
                          Go to Courses &amp; Offerings <ArrowRight size={16} />
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="user-course-tools">
                        <input
                          type="search"
                          aria-label="Search courses"
                          placeholder="Search course name, code, or level"
                          value={courseSearch}
                          onChange={(event) => {
                            setCourseSearch(event.target.value);
                            setCoursePage(0);
                          }}
                        />
                        {coursePageCount > 1 && <span>Page {coursePage + 1} of {coursePageCount}</span>}
                      </div>
                      <div className="user-course-grid">
                        {pageCourses.map((course) => (
                          <label key={course.id} className="user-course-option">
                            <input
                              type="checkbox"
                              checked={formData.course_ids.includes(course.id)}
                              onChange={(event) => setFormData({
                                ...formData,
                                course_ids: event.target.checked
                                  ? [...formData.course_ids, course.id]
                                  : formData.course_ids.filter((id) => id !== course.id),
                              })}
                            />
                            <span>
                              <strong>{course.course_code}</strong> — {course.course_name}
                              <small>Level {course.level} · Semester {course.semester}</small>
                            </span>
                          </label>
                        ))}
                        {pageCourses.length === 0 && <p className="user-course-empty-search">No courses match that search.</p>}
                      </div>
                      {coursePageCount > 1 && (
                        <div className="user-course-pagination">
                          <button type="button" disabled={coursePage === 0} onClick={() => setCoursePage((page) => page - 1)}>Previous</button>
                          <button type="button" disabled={coursePage >= coursePageCount - 1} onClick={() => setCoursePage((page) => page + 1)}>Next</button>
                        </div>
                      )}
                    </>
                  )}
                  <div className="user-form-field user-academic-year">
                    <label className="input-label" htmlFor="academic-year">Academic year</label>
                    <input
                      id="academic-year"
                      type="text"
                      className="input-field"
                      required
                      maxLength={20}
                      value={formData.academic_year}
                      onChange={(e) => setFormData({ ...formData, academic_year: e.target.value })}
                      placeholder="e.g. 2026/2027"
                    />
                  </div>
                </div>
              )}
              <div className="user-modal-actions" style={{ display: 'flex', gap: '1rem' }}>
                {formStep === 2 && !isSuperAdmin && !editingUser && formData.role === 'LECTURER' ? (
                  <button type="button" onClick={() => setFormStep(1)} className="btn user-cancel-button" style={{ flex: 1 }}>Back</button>
                ) : (
                  <button type="button" onClick={() => setIsModalOpen(false)} className="btn user-cancel-button" style={{ flex: 1 }}>Cancel</button>
                )}
                <button
                  type="submit"
                  disabled={saving || (
                    formStep === 2
                    && !isSuperAdmin
                    && !editingUser
                    && formData.role === 'LECTURER'
                    && availableCourses.length === 0
                  )}
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                >
                  {saving
                    ? 'Saving...'
                    : !editingUser && !isSuperAdmin && formData.role === 'LECTURER' && formStep === 1
                      ? 'Continue to courses'
                      : editingUser ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
