import { Calendar, Check, Clock, FileDown, FileSpreadsheet, X } from 'lucide-react';
import { escapeCsvCell, formatSessionDate, formatSessionTime, triggerCsvDownload } from './formatters';
import type { SessionRosterPayload } from './types';

interface Props {
  roster: SessionRosterPayload;
  courses: any[];
  onClose: () => void;
  onOpenSemesterExport: (offeringId?: string) => void;
  onNotify: (msg: string) => void;
}

export default function SessionRosterModal({
  roster,
  courses,
  onClose,
  onOpenSemesterExport,
  onNotify,
}: Props) {
  const handleExportCsv = () => {
    if (!roster.records || roster.records.length === 0) {
      onNotify('No attendance records to export for this session.');
      return;
    }
    const headers = 'Student Name,Index Number,Status,Verification Method,Check-In Time\n';
    const rows = roster.records
      .map((r) =>
        [
          escapeCsvCell(r.name),
          escapeCsvCell(r.index_number),
          escapeCsvCell(r.status),
          escapeCsvCell(r.method),
          escapeCsvCell(new Date(r.checked_in_at).toLocaleTimeString()),
        ].join(','),
      )
      .join('\n');
    triggerCsvDownload(
      `attendance_${roster.session.course_code}_${new Date(roster.session.start_time).toISOString().slice(0, 10)}.csv`,
      headers + rows,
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
        maxWidth: '750px',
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

        <div style={{ marginBottom: '1.5rem', borderBottom: '1px solid #E2E8F0', paddingBottom: '1rem' }}>
          <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.2rem 0.6rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700 }}>
            {roster.session.course_code}
          </span>
          <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0.5rem 0 0.25rem 0' }}>
            {roster.session.course_name}
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', color: 'var(--text-secondary)', fontSize: '0.85rem', flexWrap: 'wrap' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Calendar size={14} />
              {formatSessionDate(roster.session.start_time)}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Clock size={14} />
              {formatSessionTime(roster.session.start_time)}
              {roster.session.end_time && ` – ${formatSessionTime(roster.session.end_time)}`}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Attended Students ({roster.records.length}{roster.session.enrolled_count ? ` / ${roster.session.enrolled_count}` : ''})
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button
              onClick={handleExportCsv}
              className="btn btn-sm btn-secondary"
              title="Export this single day's attendance"
            >
              <FileDown size={14} /> Export Daily CSV
            </button>
            <button
              onClick={() => {
                const foundCourse = courses.find((c) => c.course?.course_code === roster.session.course_code);
                onOpenSemesterExport(foundCourse?.id);
              }}
              className="btn btn-sm btn-primary"
            >
              <FileSpreadsheet size={14} /> Export Semester Broadsheet
            </button>
          </div>
        </div>

        {roster.records.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem 0' }}>
            No students checked in during this session.
          </p>
        ) : (
          <div style={{ overflowX: 'auto', border: '1px solid #E2E8F0', borderRadius: '8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)' }}>#</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)' }}>Student Name</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)' }}>Index Number</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)' }}>Check-in Time</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: 'var(--text-secondary)' }}>Verification</th>
                </tr>
              </thead>
              <tbody>
                {roster.records.map((r, idx) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>{idx + 1}</td>
                    <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</td>
                    <td style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>{r.index_number}</td>
                    <td style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>
                      {new Date(r.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                      <span style={{ backgroundColor: '#ECFDF5', color: '#059669', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Check size={12} /> {r.method}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
