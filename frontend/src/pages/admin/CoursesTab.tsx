import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Trash2, BookOpen, CalendarRange } from 'lucide-react';
import api from '../../lib/api';
import PaginationBar from '../../components/PaginationBar';

const PAGE_SIZE = 100;

interface Course {
  id: string;
  course_code: string;
  course_name: string;
  credit_hours: number;
  level: number;
  semester: number;
  department?: { id: string; name: string };
  offerings_count: number;
}

interface CourseOffering {
  id: string;
  course_code: string;
  course_name: string;
  department: string;
  lecturer_id: string;
  lecturer_name: string;
  semester: string;
  academic_year: string;
  enrolled: number;
  sessions: number;
}

interface StaffOption {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
}

const currentAcademicYear = () => {
  const year = new Date().getFullYear();
  return `${year}/${year + 1}`;
};

export default function CoursesTab() {
  const [subTab, setSubTab] = useState<'courses' | 'offerings'>('courses');

  // Courses state
  const [courses, setCourses] = useState<Course[]>([]);
  const [coursePage, setCoursePage] = useState(1);
  const [courseTotalCount, setCourseTotalCount] = useState(0);
  const [loadingCourses, setLoadingCourses] = useState(true);

  // Offerings state
  const [offerings, setOfferings] = useState<CourseOffering[]>([]);
  const [offeringPage, setOfferingPage] = useState(1);
  const [offeringTotalCount, setOfferingTotalCount] = useState(0);
  const [loadingOfferings, setLoadingOfferings] = useState(true);
  const [assignableCourses, setAssignableCourses] = useState<Course[]>([]);
  const [lecturers, setLecturers] = useState<StaffOption[]>([]);
  const [defaultAcademicYear, setDefaultAcademicYear] = useState(currentAcademicYear());
  const [confirmDeleteOfferingId, setConfirmDeleteOfferingId] = useState<string | null>(null);
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);

  // Course modal state
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseForm, setCourseForm] = useState({
    course_code: '',
    course_name: '',
    credit_hours: 3,
    level: 100,
    semester: 1,
  });

  // Offering modal state
  const [isOfferingModalOpen, setIsOfferingModalOpen] = useState(false);
  const [offeringForm, setOfferingForm] = useState({
    course_id: '',
    lecturer_id: '',
    semester: 1,
    academic_year: currentAcademicYear(),
  });

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const fetchCourses = useCallback(async (targetPage = coursePage) => {
    setLoadingCourses(true);
    try {
      const res = await api.get('/admin/courses', { params: { page: targetPage, limit: PAGE_SIZE } });
      setCourses(res.data);
      const totalHeader = Number(res.headers?.['x-total-count']);
      setCourseTotalCount(Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : res.data.length);
    } finally {
      setLoadingCourses(false);
    }
  }, [coursePage]);

  const fetchOfferings = useCallback(async (targetPage = offeringPage) => {
    setLoadingOfferings(true);
    try {
      const res = await api.get('/admin/offerings', { params: { page: targetPage, limit: PAGE_SIZE } });
      setOfferings(res.data);
      const totalHeader = Number(res.headers?.['x-total-count']);
      setOfferingTotalCount(Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : res.data.length);
    } finally {
      setLoadingOfferings(false);
    }
  }, [offeringPage]);

  const fetchOfferingOptions = useCallback(async () => {
    try {
      const [coursesRes, usersRes, defaultsRes] = await Promise.all([
        api.get('/admin/courses', { params: { limit: 500 } }),
        api.get('/admin/users', { params: { limit: 500 } }),
        api.get('/settings/defaults'),
      ]);
      setAssignableCourses(coursesRes.data);
      setLecturers(
        usersRes.data.filter(
          (u: StaffOption) => u.status === 'ACTIVE' && (u.role === 'LECTURER' || u.role === 'HOD'),
        ),
      );
      if (defaultsRes.data?.academic_year) {
        setDefaultAcademicYear(defaultsRes.data.academic_year);
      }
    } catch {
      // Options load best-effort; modal validates selections cleanly.
    }
  }, []);

  useEffect(() => { fetchCourses(coursePage); }, [fetchCourses, coursePage]);
  useEffect(() => { fetchOfferings(offeringPage); }, [fetchOfferings, offeringPage]);
  useEffect(() => { fetchOfferingOptions(); }, [fetchOfferingOptions]);

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage('');
    try {
      if (editingCourseId) {
        await api.patch(`/admin/courses/${editingCourseId}`, courseForm);
      } else {
        await api.post('/admin/courses', courseForm);
      }
      setIsCourseModalOpen(false);
      setEditingCourseId(null);
      setCourseForm({ course_code: '', course_name: '', credit_hours: 3, level: 100, semester: 1 });
      fetchCourses(coursePage);
      fetchOfferingOptions();
    } catch (e: any) {
      setErrorMessage(e.response?.data?.message || 'Error saving course');
    } finally {
      setSaving(false);
    }
  };

  const openEditCourseModal = (course: Course) => {
    setErrorMessage('');
    setEditingCourseId(course.id);
    setCourseForm({
      course_code: course.course_code,
      course_name: course.course_name,
      credit_hours: course.credit_hours,
      level: course.level || 100,
      semester: course.semester || 1,
    });
    setIsCourseModalOpen(true);
  };

  const handleDeleteCourse = async (id: string) => {
    setErrorMessage('');
    try {
      await api.delete(`/admin/courses/${id}`);
      setConfirmDeleteCourseId(null);
      fetchCourses(coursePage);
      fetchOfferings(offeringPage);
      fetchOfferingOptions();
    } catch (e: any) {
      setErrorMessage(e.response?.data?.message || 'Error deleting course');
    }
  };

  const openAddOfferingModal = () => {
    setErrorMessage('');
    const firstCourse = assignableCourses[0];
    setOfferingForm({
      course_id: firstCourse?.id || '',
      lecturer_id: lecturers[0]?.id || '',
      semester: firstCourse?.semester || 1,
      academic_year: defaultAcademicYear,
    });
    setIsOfferingModalOpen(true);
  };

  const handleSaveOffering = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage('');
    try {
      await api.post('/admin/offerings', offeringForm);
      setIsOfferingModalOpen(false);
      fetchOfferings(offeringPage);
      fetchCourses(coursePage);
    } catch (e: any) {
      setErrorMessage(e.response?.data?.message || 'Error creating course offering');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOffering = async (id: string) => {
    setErrorMessage('');
    try {
      await api.delete(`/admin/offerings/${id}`);
      setConfirmDeleteOfferingId(null);
      fetchOfferings(offeringPage);
      fetchCourses(coursePage);
    } catch (e: any) {
      setErrorMessage(e.response?.data?.message || 'Error removing course offering');
    }
  };

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h4 style={{ fontWeight: 700 }}>Courses &amp; Offerings</h4>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
            Curriculum courses and lecturer assignments for {sessionStorage.getItem('department') ? `${sessionStorage.getItem('department')} Department` : 'your department'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', backgroundColor: '#F1F5F9', padding: '0.25rem', borderRadius: '8px', gap: '0.25rem' }}>
            <button
              type="button"
              onClick={() => { setSubTab('courses'); setErrorMessage(''); }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.45rem 0.9rem',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '0.82rem',
                backgroundColor: subTab === 'courses' ? 'white' : 'transparent',
                color: subTab === 'courses' ? 'var(--primary-color)' : 'var(--text-secondary)',
                boxShadow: subTab === 'courses' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              <BookOpen size={15} /> Courses ({courseTotalCount})
            </button>
            <button
              type="button"
              onClick={() => { setSubTab('offerings'); setErrorMessage(''); }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.45rem 0.9rem',
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '0.82rem',
                backgroundColor: subTab === 'offerings' ? 'white' : 'transparent',
                color: subTab === 'offerings' ? 'var(--primary-color)' : 'var(--text-secondary)',
                boxShadow: subTab === 'offerings' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              <CalendarRange size={15} /> Offerings ({offeringTotalCount})
            </button>
          </div>

          {subTab === 'courses' ? (
            <button
              type="button"
              onClick={() => {
                setErrorMessage('');
                setEditingCourseId(null);
                setCourseForm({ course_code: '', course_name: '', credit_hours: 3, level: 100, semester: 1 });
                setIsCourseModalOpen(true);
              }}
              className="btn btn-primary"
              style={{ padding: '0 1.25rem', height: '40px', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Plus size={18} /> Add Course
            </button>
          ) : (
            <button
              type="button"
              onClick={openAddOfferingModal}
              disabled={assignableCourses.length === 0 || lecturers.length === 0}
              className="btn btn-primary"
              style={{ padding: '0 1.25rem', height: '40px', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Plus size={18} /> Assign Course Offering
            </button>
          )}
        </div>
      </div>

      {errorMessage && !isCourseModalOpen && !isOfferingModalOpen && (
        <div role="alert" style={{ margin: '1rem 1.5rem 0', padding: '0.75rem 1rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.85rem' }}>
          {errorMessage}
        </div>
      )}

      {subTab === 'courses' ? (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Course Code</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Course Name</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Level / Sem</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Department</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Credits</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Offerings</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingCourses ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem' }}>Loading courses...</td></tr>
                ) : courses.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem' }}>No courses found.</td></tr>
                ) : (
                  courses.map(c => (
                    <tr key={c.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '1rem 1.5rem', fontWeight: 600 }}>
                        <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.15rem 0.5rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem' }}>{c.course_code}</span>
                      </td>
                      <td style={{ padding: '1rem 1.5rem', fontWeight: 600 }}>{c.course_name}</td>
                      <td style={{ padding: '1rem 1.5rem' }}>L{c.level} / S{c.semester}</td>
                      <td style={{ padding: '1rem 1.5rem', color: 'var(--text-secondary)' }}>{c.department?.name || '—'}</td>
                      <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>{c.credit_hours}</td>
                      <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>{c.offerings_count}</td>
                      <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', alignItems: 'center' }}>
                          <button type="button" onClick={() => openEditCourseModal(c)} style={{ padding: '0.25rem', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }} title="Edit course">
                            <Edit2 size={16} />
                          </button>
                          {confirmDeleteCourseId === c.id ? (
                            <>
                              <button type="button" onClick={() => handleDeleteCourse(c.id)} style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', border: 'none', background: '#DC2626', color: 'white', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
                                Confirm
                              </button>
                              <button type="button" onClick={() => setConfirmDeleteCourseId(null)} style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', border: '1px solid #CBD5E1', background: 'white', fontSize: '0.75rem', cursor: 'pointer' }}>
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button type="button" onClick={() => setConfirmDeleteCourseId(c.id)} style={{ padding: '0.25rem', background: 'none', border: 'none', color: 'var(--danger-color, #ef4444)', cursor: 'pointer' }} title="Delete course">
                              <Trash2 size={16} />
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
          <PaginationBar page={coursePage} pageSize={PAGE_SIZE} totalCount={courseTotalCount} onPageChange={setCoursePage} />
        </>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Course</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Assigned Lecturer</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Academic Year / Sem</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Enrolled</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Sessions</th>
                  <th style={{ padding: '0.875rem 1.5rem', textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingOfferings ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', padding: '2rem' }}>Loading course offerings...</td></tr>
                ) : offerings.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', padding: '2rem' }}>No course offerings assigned yet.</td></tr>
                ) : (
                  offerings.map((o) => (
                    <tr key={o.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '1rem 1.5rem' }}>
                        <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.15rem 0.5rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 600, marginRight: '0.5rem' }}>
                          {o.course_code}
                        </span>
                        <span style={{ fontWeight: 600 }}>{o.course_name}</span>
                      </td>
                      <td style={{ padding: '1rem 1.5rem', fontWeight: 500 }}>{o.lecturer_name}</td>
                      <td style={{ padding: '1rem 1.5rem', color: 'var(--text-secondary)' }}>{o.academic_year} · Sem {o.semester}</td>
                      <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>{o.enrolled}</td>
                      <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>{o.sessions}</td>
                      <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                        {confirmDeleteOfferingId === o.id ? (
                          <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                            <button type="button" onClick={() => handleDeleteOffering(o.id)} style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', border: 'none', background: '#DC2626', color: 'white', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
                              Confirm
                            </button>
                            <button type="button" onClick={() => setConfirmDeleteOfferingId(null)} style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', border: '1px solid #CBD5E1', background: 'white', fontSize: '0.75rem', cursor: 'pointer' }}>
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteOfferingId(o.id)} style={{ padding: '0.25rem', background: 'none', border: 'none', color: 'var(--danger-color, #ef4444)', cursor: 'pointer' }} title="Remove offering">
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar page={offeringPage} pageSize={PAGE_SIZE} totalCount={offeringTotalCount} onPageChange={setOfferingPage} />
        </>
      )}

      {isCourseModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h3 style={{ fontWeight: 700, fontSize: '1.25rem' }}>{editingCourseId ? 'Edit Course' : 'Add New Course'}</h3>
              <button type="button" onClick={() => setIsCourseModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>✕</button>
            </div>

            <form onSubmit={handleSaveCourse}>
              {errorMessage && (
                <div role="alert" style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  {errorMessage}
                </div>
              )}
              <div style={{ marginBottom: '1rem' }}>
                <label className="input-label">Course Code</label>
                <input
                  type="text"
                  className="input-field"
                  required
                  value={courseForm.course_code}
                  onChange={e => setCourseForm({ ...courseForm, course_code: e.target.value })}
                  placeholder="e.g. CS101"
                />
              </div>
              <div style={{ marginBottom: '1rem' }}>
                <label className="input-label">Course Name</label>
                <input
                  type="text"
                  className="input-field"
                  required
                  value={courseForm.course_name}
                  onChange={e => setCourseForm({ ...courseForm, course_name: e.target.value })}
                  placeholder="e.g. Introduction to Programming"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div>
                  <label className="input-label">Level</label>
                  <select className="input-field" value={courseForm.level} onChange={e => setCourseForm({ ...courseForm, level: parseInt(e.target.value, 10) })} style={{ appearance: 'auto', cursor: 'pointer' }}>
                    <option value="100">Level 100</option>
                    <option value="200">Level 200</option>
                    <option value="300">Level 300</option>
                    <option value="400">Level 400</option>
                    <option value="500">Level 500</option>
                  </select>
                </div>
                <div>
                  <label className="input-label">Semester</label>
                  <select className="input-field" value={courseForm.semester} onChange={e => setCourseForm({ ...courseForm, semester: parseInt(e.target.value, 10) })} style={{ appearance: 'auto', cursor: 'pointer' }}>
                    <option value="1">Semester 1</option>
                    <option value="2">Semester 2</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label className="input-label">Credit Hours</label>
                <input
                  type="number"
                  min="1"
                  max="12"
                  className="input-field"
                  required
                  value={courseForm.credit_hours}
                  onChange={e => setCourseForm({ ...courseForm, credit_hours: parseInt(e.target.value, 10) })}
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
                <button type="button" onClick={() => setIsCourseModalOpen(false)} className="btn" style={{ flex: 1, backgroundColor: '#F1F5F9', color: 'var(--text-primary)' }}>Cancel</button>
                <button type="submit" disabled={saving} className="btn btn-primary" style={{ flex: 1 }}>{saving ? 'Saving...' : 'Save Course'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isOfferingModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h3 style={{ fontWeight: 700, fontSize: '1.25rem' }}>Assign Course Offering</h3>
              <button type="button" onClick={() => setIsOfferingModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>✕</button>
            </div>

            <form onSubmit={handleSaveOffering}>
              {errorMessage && (
                <div role="alert" style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  {errorMessage}
                </div>
              )}

              <div style={{ marginBottom: '1rem' }}>
                <label className="input-label" htmlFor="offering-course">Course</label>
                <select
                  id="offering-course"
                  className="input-field"
                  required
                  style={{ appearance: 'auto', cursor: 'pointer' }}
                  value={offeringForm.course_id}
                  onChange={(e) => {
                    const selected = assignableCourses.find((c) => c.id === e.target.value);
                    setOfferingForm({
                      ...offeringForm,
                      course_id: e.target.value,
                      semester: selected?.semester || offeringForm.semester,
                    });
                  }}
                >
                  <option value="">Select a course</option>
                  {assignableCourses.map((c) => (
                    <option key={c.id} value={c.id}>{c.course_code} — {c.course_name} (Level {c.level})</option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label className="input-label" htmlFor="offering-lecturer">Lecturer</label>
                <select
                  id="offering-lecturer"
                  className="input-field"
                  required
                  style={{ appearance: 'auto', cursor: 'pointer' }}
                  value={offeringForm.lecturer_id}
                  onChange={(e) => setOfferingForm({ ...offeringForm, lecturer_id: e.target.value })}
                >
                  <option value="">Select an active lecturer</option>
                  {lecturers.map((l) => (
                    <option key={l.id} value={l.id}>{l.name} ({l.email})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <label className="input-label" htmlFor="offering-semester">Semester</label>
                  <select
                    id="offering-semester"
                    className="input-field"
                    style={{ appearance: 'auto', cursor: 'pointer' }}
                    value={offeringForm.semester}
                    onChange={(e) => setOfferingForm({ ...offeringForm, semester: parseInt(e.target.value, 10) })}
                  >
                    <option value={1}>Semester 1</option>
                    <option value={2}>Semester 2</option>
                  </select>
                </div>
                <div>
                  <label className="input-label" htmlFor="offering-academic-year">Academic Year</label>
                  <input
                    id="offering-academic-year"
                    type="text"
                    className="input-field"
                    required
                    maxLength={20}
                    value={offeringForm.academic_year}
                    onChange={(e) => setOfferingForm({ ...offeringForm, academic_year: e.target.value })}
                    placeholder="e.g. 2026/2027"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
                <button type="button" onClick={() => setIsOfferingModalOpen(false)} className="btn" style={{ flex: 1, backgroundColor: '#F1F5F9', color: 'var(--text-primary)' }}>Cancel</button>
                <button type="submit" disabled={saving} className="btn btn-primary" style={{ flex: 1 }}>{saving ? 'Assigning...' : 'Assign Offering'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
