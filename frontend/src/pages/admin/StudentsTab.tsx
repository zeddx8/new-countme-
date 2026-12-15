import { useState, useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import { Upload, Search, Camera, Mail, Trash2, Smartphone, UserPlus } from 'lucide-react';
import api from '../../lib/api';
import PaginationBar from '../../components/PaginationBar';

const PAGE_SIZE = 100;

interface Student {
  id: string;
  name: string;
  index_number: string;
  email: string | null;
  level: number;
  face_enrolled_at: string | null;
}

export default function StudentsTab() {
  const [level, setLevel] = useState('100');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [studentForm, setStudentForm] = useState({ name: '', index_number: '', email: '', level: '100' });

  const [students, setStudents] = useState<Student[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [uploadMessage, setUploadMessage] = useState('');
  const [studentMessage, setStudentMessage] = useState('');
  const [studentMessageIsError, setStudentMessageIsError] = useState(false);
  const [invitingStudentId, setInvitingStudentId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchStudents = async (targetPage = page) => {
    setLoading(true);
    try {
      const res = await api.get('/admin/students', { params: { search, page: targetPage, limit: PAGE_SIZE } });
      setStudents(res.data);
      const totalHeader = Number(res.headers?.['x-total-count']);
      setTotalCount(Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : res.data.length);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      fetchStudents(page);
    }, 300);
    return () => clearTimeout(delayDebounceFn);
  }, [search, page]);

  const handleUpload = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('level', level);

    setUploading(true);
    try {
      const response = await api.post('/admin/students/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const result = response.data;
      const rowErrors = result.row_errors?.length ? ` ${result.row_errors.length} row(s) need correction.` : '';
      const inviteErrors = result.invitation_failures?.length
        ? ` ${result.invitation_failures.length} enrollment email(s) failed; retry them from the student list.`
        : '';
      setUploadMessage(`${result.message} ${result.enrollment_invitations_sent} enrollment email(s) sent.${rowErrors}${inviteErrors}`);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      fetchStudents();
    } catch (error: any) {
      console.error(error);
      setUploadMessage(error.response?.data?.message || 'Error uploading students. Check that the CSV has name, index_number, and email columns.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateStudent = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreatingStudent(true);
    setStudentMessage('');
    setStudentMessageIsError(false);
    try {
      const response = await api.post('/admin/students', studentForm);
      setStudentMessage(response.data.message);
      setStudentForm({ name: '', index_number: '', email: '', level: '100' });
      await fetchStudents();
    } catch (error: any) {
      const validationErrors = error.response?.data?.errors;
      const firstValidationError = validationErrors
        ? Object.values(validationErrors).flat()[0]
        : null;
      setStudentMessage(firstValidationError || error.response?.data?.message || 'Unable to add this student. Check the details and try again.');
      setStudentMessageIsError(true);
    } finally {
      setCreatingStudent(false);
    }
  };

  const sendEnrollmentInvite = async (student: Student) => {
    setInvitingStudentId(student.id);
    setUploadMessage('');
    try {
      const response = await api.post(`/admin/students/${student.id}/face-enrollment-invite`);
      setUploadMessage(response.data.message);
    } catch (error: any) {
      setUploadMessage(error.response?.data?.message || 'Unable to send the face-enrollment email.');
    } finally {
      setInvitingStudentId(null);
    }
  };

  const deleteFaceData = async (student: Student) => {
    if (!window.confirm(`Delete the encrypted face reference for ${student.name}? They will need lecturer review until they enroll again.`)) return;
    setInvitingStudentId(student.id);
    setUploadMessage('');
    try {
      const response = await api.delete(`/admin/students/${student.id}/face-data`);
      setUploadMessage(response.data.message);
      await fetchStudents();
    } catch (error: any) {
      setUploadMessage(error.response?.data?.message || 'Unable to delete the face reference.');
    } finally {
      setInvitingStudentId(null);
    }
  };

  const resetDeviceBinding = async (student: Student) => {
    if (!window.confirm(`Reset the attendance device binding for ${student.name}? Their next successful face check-in will bind a new device.`)) return;
    setInvitingStudentId(student.id);
    setUploadMessage('');
    try {
      const response = await api.post(`/admin/students/${student.id}/attendance-device/reset`);
      setUploadMessage(response.data.message);
    } catch (error: any) {
      setUploadMessage(error.response?.data?.message || 'Unable to reset the attendance device binding.');
    } finally {
      setInvitingStudentId(null);
    }
  };

  const invitePortal = async (student: Student) => {
    setInvitingStudentId(student.id);
    setUploadMessage('');
    try {
      const response = await api.post(`/admin/students/${student.id}/portal-invite`);
      setUploadMessage(response.data.message);
    } catch (error: any) {
      setUploadMessage(error.response?.data?.message || 'Unable to send the student portal setup email.');
    } finally {
      setInvitingStudentId(null);
    }
  };

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '1.5rem', borderBottom: '1px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
        <div>
          <h4 style={{ fontWeight: 700 }}>Students Management</h4>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.2rem 0 1.25rem 0' }}>
            Enrolled students for {sessionStorage.getItem('department') ? `${sessionStorage.getItem('department')} Department` : 'your department'}
          </p>
        </div>
        
        <div className="student-entry-options">
          <section className="student-entry-card">
          <h5 style={{ fontWeight: 600, marginBottom: '1rem' }}>Upload Class List (CSV)</h5>
          <form onSubmit={handleUpload} style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div>
              <label className="input-label">Select Level</label>
              <select 
                className="input-field" 
                value={level} 
                onChange={(e) => setLevel(e.target.value)}
                style={{ width: '150px', appearance: 'auto', cursor: 'pointer' }}
              >
                <option value="100">Level 100</option>
                <option value="200">Level 200</option>
                <option value="300">Level 300</option>
                <option value="400">Level 400</option>
                <option value="500">Level 500</option>
              </select>
            </div>
            
            <div style={{ flex: 1, minWidth: '250px' }}>
              <label className="input-label">CSV File</label>
              <input 
                ref={fileInputRef}
                type="file" 
                accept=".csv"
                className="input-field" 
                style={{ paddingTop: '0.6rem' }}
                onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)}
                required
              />
            </div>

            <button type="submit" disabled={uploading || !file} className="btn btn-primary" style={{ height: '50px' }}>
              <Upload size={18} style={{ marginRight: '0.5rem' }} />
              {uploading ? 'Uploading...' : 'Upload Students'}
            </button>
          </form>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.75rem' }}>
            CSV must include headers: <code>name</code>, <code>index_number</code>, and <code>email</code>. A one-time face-enrollment link is emailed to students without an enrolled face.
          </p>
          {uploadMessage && <p role="status" style={{ fontSize: '0.8rem', color: 'var(--primary-color)', marginTop: '0.75rem' }}>{uploadMessage}</p>}
          </section>

          <section className="student-entry-card">
            <h5 style={{ fontWeight: 600, marginBottom: '0.35rem' }}>Add a Student Directly</h5>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
              Enter one student at a time. Their face-enrollment link will be sent by email.
            </p>
            <form onSubmit={handleCreateStudent} className="student-manual-form">
              <div>
                <label className="input-label" htmlFor="manual-student-name">Full name</label>
                <input
                  id="manual-student-name"
                  className="input-field"
                  type="text"
                  autoComplete="name"
                  maxLength={255}
                  required
                  value={studentForm.name}
                  onChange={(event) => setStudentForm({ ...studentForm, name: event.target.value })}
                />
              </div>
              <div>
                <label className="input-label" htmlFor="manual-student-index">Index number</label>
                <input
                  id="manual-student-index"
                  className="input-field"
                  type="text"
                  maxLength={255}
                  required
                  value={studentForm.index_number}
                  onChange={(event) => setStudentForm({ ...studentForm, index_number: event.target.value })}
                />
              </div>
              <div>
                <label className="input-label" htmlFor="manual-student-email">Email address</label>
                <input
                  id="manual-student-email"
                  className="input-field"
                  type="email"
                  autoComplete="email"
                  maxLength={255}
                  required
                  value={studentForm.email}
                  onChange={(event) => setStudentForm({ ...studentForm, email: event.target.value })}
                />
              </div>
              <div>
                <label className="input-label" htmlFor="manual-student-level">Level</label>
                <select
                  id="manual-student-level"
                  className="input-field"
                  style={{ appearance: 'auto', cursor: 'pointer' }}
                  value={studentForm.level}
                  onChange={(event) => setStudentForm({ ...studentForm, level: event.target.value })}
                >
                  <option value="100">Level 100</option>
                  <option value="200">Level 200</option>
                  <option value="300">Level 300</option>
                  <option value="400">Level 400</option>
                  <option value="500">Level 500</option>
                </select>
              </div>
              <button type="submit" disabled={creatingStudent} className="btn btn-primary">
                <UserPlus size={16} />
                {creatingStudent ? 'Adding Student...' : 'Add Student'}
              </button>
            </form>
            {studentMessage && (
              <p
                role={studentMessageIsError ? 'alert' : 'status'}
                className={studentMessageIsError ? 'student-form-error' : 'student-form-success'}
              >
                {studentMessage}
              </p>
            )}
          </section>
        </div>
      </div>

      <div style={{ padding: '1.25rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h5 style={{ fontWeight: 600 }}>Enrolled Students</h5>
        <div style={{ position: 'relative', width: '250px' }}>
          <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
          <input 
            type="text" 
            placeholder="Search name or index..." 
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="input-field"
            style={{ padding: '0.4rem 1rem 0.4rem 2.5rem', height: '40px', fontSize: '0.875rem' }}
          />
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
              <th style={{ padding: '0.875rem 1rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Index Number</th>
              <th style={{ padding: '0.875rem 1rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Name</th>
              <th style={{ padding: '0.875rem 1rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Email</th>
              <th style={{ padding: '0.875rem 1rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Level</th>
              <th style={{ padding: '0.875rem 1rem', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase' }}>Face enrollment / controls</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem' }}>Loading students...</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem' }}>No students found. Add one directly or upload a CSV class list above.</td></tr>
            ) : (
              students.map(s => (
                <tr key={s.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '1rem', fontWeight: 600, color: 'var(--primary-color)' }}>{s.index_number}</td>
                  <td style={{ padding: '1rem', fontWeight: 500 }}>{s.name}</td>
                  <td style={{ padding: '1rem' }}>{s.email || '—'}</td>
                  <td style={{ padding: '1rem' }}>
                    <span style={{ display: 'inline-flex', padding: '0.2rem 0.6rem', backgroundColor: '#EFF6FF', color: '#1D4ED8', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
                      Level {s.level}
                    </span>
                  </td>
                  <td style={{ padding: '1rem' }}>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      style={{ marginBottom: '.5rem' }}
                      disabled={!s.email || invitingStudentId === s.id}
                      onClick={() => invitePortal(s)}
                      title={s.email ? 'Create or resend the student portal password setup link' : 'Add a student email first'}
                    >
                      <UserPlus size={14} /> {invitingStudentId === s.id ? 'Sending…' : 'Portal access'}
                    </button>
                    <br />
                    {s.face_enrolled_at ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span style={{ color: 'var(--success-color)', fontWeight: 600, fontSize: '0.8rem' }}>Enrolled</span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={invitingStudentId === s.id}
                          onClick={() => deleteFaceData(s)}
                          title="Delete the encrypted face reference"
                        >
                          <Trash2 size={15} /> Delete face data
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={invitingStudentId === s.id}
                          onClick={() => resetDeviceBinding(s)}
                          title="Reset the student's previously enrolled attendance device"
                        >
                          <Smartphone size={15} /> Reset device
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!s.email || invitingStudentId === s.id}
                        onClick={() => sendEnrollmentInvite(s)}
                        title={s.email ? 'Send a fresh one-time face-enrollment link' : 'Add an email address before inviting'}
                      >
                        {invitingStudentId === s.id ? <Mail size={15} /> : <Camera size={15} />}
                        {invitingStudentId === s.id ? ' Sending...' : ' Invite'}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <PaginationBar page={page} pageSize={PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
    </div>
  );
}
