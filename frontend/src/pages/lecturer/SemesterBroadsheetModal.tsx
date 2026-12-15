import { FileDown, FileSpreadsheet, RefreshCw, X } from 'lucide-react';
import { escapeCsvCell, triggerCsvDownload } from './formatters';

interface Props {
  courses: any[];
  semesterOfferingId: string;
  semesterData: any;
  isLoading: boolean;
  onSelectOffering: (offeringId: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export default function SemesterBroadsheetModal({
  courses,
  semesterOfferingId,
  semesterData,
  isLoading,
  onSelectOffering,
  onClose,
  onNotify,
}: Props) {
  const downloadSemesterCsv = () => {
    if (!semesterData || !semesterData.students || semesterData.students.length === 0) {
      onNotify('No attendance data available to export.');
      return;
    }
    const course = semesterData.course;
    const sessionDates = semesterData.session_dates || [];

    const meta = [
      'CountMe Semester Attendance Broadsheet',
      [
        escapeCsvCell(`Course Code: ${course.code}`),
        escapeCsvCell(`Course Name: ${course.name}`),
        escapeCsvCell(`Academic Year: ${course.academic_year || '—'}`),
        escapeCsvCell(`Semester: ${course.semester || '—'}`),
        escapeCsvCell(`Total Sessions: ${semesterData.total_sessions}`),
      ].join(','),
      '',
    ];

    const headers = [
      'Index Number',
      'Student Name',
      'Level',
      'Total Sessions Held',
      'Attended Sessions',
      'Attendance Rate (%)',
      'Exam Eligibility (>=75%)',
      ...sessionDates.map((d: string) => escapeCsvCell(d)),
    ];

    const rows = semesterData.students.map((s: any) => {
      const sessionFlags = (s.sessions || []).map((sess: any) => (sess.present ? 'Present' : 'Absent'));
      return [
        escapeCsvCell(s.index_number),
        escapeCsvCell(s.name),
        escapeCsvCell(s.level || 100),
        escapeCsvCell(s.total_sessions),
        escapeCsvCell(s.sessions_present),
        escapeCsvCell(`${s.attendance_rate}%`),
        escapeCsvCell(s.eligibility),
        ...sessionFlags.map((flag: string) => escapeCsvCell(flag)),
      ].join(',');
    });

    triggerCsvDownload(
      `semester_attendance_${course.code}_sem${course.semester || 1}.csv`,
      [...meta, headers.join(','), ...rows].join('\n'),
    );
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '1rem',
    }}>
      <div className="card" style={{
        maxWidth: '850px',
        width: '100%',
        maxHeight: '90vh',
        overflowY: 'auto',
        padding: '2rem',
        position: 'relative',
      }}>
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '1.25rem',
            right: '1.25rem',
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            border: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            color: '#64748B',
          }}
          title="Close modal"
        >
          <X size={16} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <div style={{ padding: '0.5rem', backgroundColor: '#EFF6FF', borderRadius: 'var(--radius-md)' }}>
            <FileSpreadsheet size={24} color="var(--primary-color)" />
          </div>
          <div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>Semester Attendance Broadsheet</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.825rem', margin: '0.2rem 0 0 0' }}>
              Cumulative aggregate attendance reporting across all lecture sessions for the semester.
            </p>
          </div>
        </div>

        <div style={{ marginBottom: '1.5rem', backgroundColor: '#F8FAFC', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid #E2E8F0' }}>
          <label className="input-label" style={{ marginBottom: '0.4rem' }}>Select Course Offering</label>
          <select
            className="input-field"
            value={semesterOfferingId}
            onChange={(e) => onSelectOffering(e.target.value)}
          >
            <option value="">— Choose a course offering —</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.course?.course_code} — {c.course?.course_name} (Semester {c.semester})
              </option>
            ))}
          </select>
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
            <RefreshCw size={28} className="animate-spin" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
            <p>Compiling semester broadsheet and eligibility...</p>
          </div>
        ) : semesterData ? (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
              <div style={{ backgroundColor: '#F1F5F9', padding: '0.75rem 1rem', borderRadius: '8px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Sessions Held</span>
                <p style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--primary-color)', margin: '0.25rem 0 0 0' }}>{semesterData.total_sessions}</p>
              </div>
              <div style={{ backgroundColor: '#F1F5F9', padding: '0.75rem 1rem', borderRadius: '8px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Students</span>
                <p style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0 0 0' }}>{semesterData.students.length}</p>
              </div>
              <div style={{ backgroundColor: '#F0FDF4', padding: '0.75rem 1rem', borderRadius: '8px', textAlign: 'center', border: '1px solid #BBF7D0' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>Exam Eligible (≥75%)</span>
                <p style={{ fontSize: '1.35rem', fontWeight: 800, color: '#166534', margin: '0.25rem 0 0 0' }}>
                  {semesterData.students.filter((s: any) => s.eligibility === 'ELIGIBLE').length}
                </p>
              </div>
              <div style={{ backgroundColor: '#FEF2F2', padding: '0.75rem 1rem', borderRadius: '8px', textAlign: 'center', border: '1px solid #FECACA' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#991B1B', textTransform: 'uppercase' }}>At Risk (&lt;75%)</span>
                <p style={{ fontSize: '1.35rem', fontWeight: 800, color: '#991B1B', margin: '0.25rem 0 0 0' }}>
                  {semesterData.students.filter((s: any) => s.eligibility !== 'ELIGIBLE').length}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Semester Attendance Records ({semesterData.students.length} students)
              </span>
              <button onClick={downloadSemesterCsv} className="btn btn-sm btn-primary">
                <FileDown size={14} /> Download Semester CSV (Broadsheet)
              </button>
            </div>

            <div style={{ overflowX: 'auto', border: '1px solid #E2E8F0', borderRadius: '8px', maxHeight: '350px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                <thead style={{ position: 'sticky', top: 0, backgroundColor: '#F8FAFC', zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #E2E8F0' }}>
                    <th style={{ padding: '0.65rem 0.85rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)' }}>#</th>
                    <th style={{ padding: '0.65rem 0.85rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)' }}>Index No</th>
                    <th style={{ padding: '0.65rem 0.85rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)' }}>Student Name</th>
                    <th style={{ padding: '0.65rem 0.85rem', textAlign: 'center', fontWeight: 700, color: 'var(--text-secondary)' }}>Attended</th>
                    <th style={{ padding: '0.65rem 0.85rem', textAlign: 'center', fontWeight: 700, color: 'var(--text-secondary)' }}>Attendance %</th>
                    <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 700, color: 'var(--text-secondary)' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {semesterData.students.map((s: any, idx: number) => {
                    const isAtRisk = s.eligibility !== 'ELIGIBLE';
                    return (
                      <tr key={s.student_id} style={{ borderBottom: '1px solid #F1F5F9', backgroundColor: isAtRisk ? '#FFFBEB' : 'transparent' }}>
                        <td style={{ padding: '0.65rem 0.85rem', color: 'var(--text-secondary)' }}>{idx + 1}</td>
                        <td style={{ padding: '0.65rem 0.85rem', fontFamily: 'monospace', fontWeight: 600 }}>{s.index_number}</td>
                        <td style={{ padding: '0.65rem 0.85rem', fontWeight: 600 }}>{s.name}</td>
                        <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                          {s.sessions_present} / {s.total_sessions}
                        </td>
                        <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center', fontWeight: 700, color: isAtRisk ? 'var(--warning-color)' : 'var(--success-color)' }}>
                          {s.attendance_rate}%
                        </td>
                        <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>
                          {s.eligibility === 'ELIGIBLE' ? (
                            <span style={{ backgroundColor: '#DCFCE7', color: '#166534', padding: '0.15rem 0.5rem', borderRadius: '4px', fontSize: '0.725rem', fontWeight: 700 }}>
                              ELIGIBLE
                            </span>
                          ) : (
                            <span style={{ backgroundColor: '#FEE2E2', color: '#991B1B', padding: '0.15rem 0.5rem', borderRadius: '4px', fontSize: '0.725rem', fontWeight: 700 }}>
                              AT RISK (&lt;75%)
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
            Select a course offering above to preview the semester attendance broadsheet.
          </p>
        )}
      </div>
    </div>
  );
}
