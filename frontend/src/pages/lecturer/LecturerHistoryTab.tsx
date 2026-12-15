import type { FormEvent } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Clock,
  Eye,
  FileDown,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { escapeCsvCell, formatSessionDate, formatSessionTime, triggerCsvDownload } from './formatters';
import type { SessionHistoryItem, StudentRecordItem } from './types';

interface Props {
  courses: any[];
  historySessions: SessionHistoryItem[];
  studentRecords: StudentRecordItem[];
  recordsTotalCount?: number | null;
  recordsTruncated?: boolean;
  isLoadingHistory: boolean;
  isLoadingRecords: boolean;
  searchStudent: string;
  setSearchStudent: (v: string) => void;
  filterOfferingId: string;
  setFilterOfferingId: (v: string) => void;
  filterLevel: string;
  setFilterLevel: (v: string) => void;
  filterSemester: string;
  setFilterSemester: (v: string) => void;
  filterDate: string;
  setFilterDate: (v: string) => void;
  historyViewMode: 'sessions' | 'records';
  setHistoryViewMode: (m: 'sessions' | 'records') => void;
  onSearch: (e?: FormEvent) => void;
  onReset: () => void;
  onRefresh: () => void;
  onViewRoster: (sessionId: string) => void;
  onOpenSemesterExport: (offeringId?: string) => void;
  onNotify: (msg: string) => void;
}

export default function LecturerHistoryTab({
  courses,
  historySessions,
  studentRecords,
  recordsTotalCount,
  recordsTruncated,
  isLoadingHistory,
  isLoadingRecords,
  searchStudent,
  setSearchStudent,
  filterOfferingId,
  setFilterOfferingId,
  filterLevel,
  setFilterLevel,
  filterSemester,
  setFilterSemester,
  filterDate,
  setFilterDate,
  historyViewMode,
  setHistoryViewMode,
  onSearch,
  onReset,
  onRefresh,
  onViewRoster,
  onOpenSemesterExport,
  onNotify,
}: Props) {
  const hasFilters = Boolean(searchStudent || filterOfferingId || filterLevel || filterSemester || filterDate);
  const hasSessionFilters = Boolean(filterOfferingId || filterLevel || filterSemester || filterDate);

  const exportFilteredRecordsCsv = () => {
    if (studentRecords.length === 0) {
      onNotify('No attendance records to export.');
      return;
    }
    const headers = [
      'Student Name',
      'Index Number',
      'Level',
      'Semester',
      'Course Code',
      'Course Name',
      'Session Date',
      'Verification Method',
      'Status',
      'Recorded At',
    ];
    const rows = studentRecords.map((r) =>
      [
        escapeCsvCell(r.student_name),
        escapeCsvCell(r.index_number),
        escapeCsvCell(r.level || 100),
        escapeCsvCell(r.semester ? `Semester ${r.semester}` : '—'),
        escapeCsvCell(r.course_code),
        escapeCsvCell(r.course_name),
        escapeCsvCell(formatSessionDate(r.session_date)),
        escapeCsvCell(r.method),
        escapeCsvCell(r.status),
        escapeCsvCell(r.checked_in_at ? new Date(r.checked_in_at).toLocaleTimeString() : '—'),
      ].join(','),
    );
    triggerCsvDownload(
      `attendance_records_${new Date().toISOString().slice(0, 10)}.csv`,
      [headers.join(','), ...rows].join('\n'),
    );
  };

  return (
    <div className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
            Attendance Records & History
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Search and filter by student name, academic level, course, or date. Review sessions and individual check-ins.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            onClick={() => onOpenSemesterExport(filterOfferingId || undefined)}
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', height: '38px', fontSize: '0.85rem' }}
          >
            <FileSpreadsheet size={16} />
            Export Semester Attendance
          </button>
          <button
            onClick={onRefresh}
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', height: '38px', fontSize: '0.85rem' }}
          >
            <RefreshCw size={15} className={isLoadingHistory || isLoadingRecords ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="card" style={{ marginBottom: '1.5rem', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', padding: '1.25rem 1.5rem' }}>
        <form onSubmit={onSearch} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', alignItems: 'end' }}>
            <div>
              <label className="input-label" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.35rem', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <Search size={13} color="var(--primary-color)" /> Student Name / Index
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="e.g. Kwame Mensah or TU..."
                value={searchStudent}
                onChange={(e) => setSearchStudent(e.target.value)}
                style={{ backgroundColor: 'white' }}
              />
            </div>

            <div>
              <label className="input-label" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.35rem', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <BookOpen size={13} color="var(--primary-color)" /> Course
              </label>
              <select
                className="input-field"
                value={filterOfferingId}
                onChange={(e) => setFilterOfferingId(e.target.value)}
                style={{ backgroundColor: 'white' }}
              >
                <option value="">All Courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course?.course_code} — {c.course?.course_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="input-label" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.35rem', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <Layers size={13} color="var(--primary-color)" /> Academic Level
              </label>
              <select
                className="input-field"
                value={filterLevel}
                onChange={(e) => setFilterLevel(e.target.value)}
                style={{ backgroundColor: 'white' }}
              >
                <option value="">All Levels</option>
                <option value="100">Level 100</option>
                <option value="200">Level 200</option>
                <option value="300">Level 300</option>
                <option value="400">Level 400</option>
              </select>
            </div>

            <div>
              <label className="input-label" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.35rem', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <GraduationCap size={13} color="var(--primary-color)" /> Semester
              </label>
              <select
                className="input-field"
                value={filterSemester}
                onChange={(e) => setFilterSemester(e.target.value)}
                style={{ backgroundColor: 'white' }}
              >
                <option value="">All Semesters</option>
                <option value="1">Semester 1</option>
                <option value="2">Semester 2</option>
              </select>
            </div>

            <div>
              <label className="input-label" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.35rem', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <Calendar size={13} color="var(--primary-color)" /> Specific Date
              </label>
              <input
                type="date"
                className="input-field"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                style={{ backgroundColor: 'white' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ flex: 1, height: '42px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.85rem' }}
              >
                <Search size={15} /> Search Records
              </button>
              {hasFilters && (
                <button
                  type="button"
                  onClick={onReset}
                  className="btn btn-secondary"
                  style={{ height: '42px', padding: '0 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem' }}
                  title="Clear filters"
                >
                  <X size={15} /> Reset
                </button>
              )}
            </div>
          </div>

          {hasFilters && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.5rem', borderTop: '1px dashed #CBD5E1', fontSize: '0.8rem' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Active Filters:</span>
              {searchStudent && (
                <span style={{ backgroundColor: '#EFF6FF', color: 'var(--primary-color)', padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-full)', fontWeight: 600 }}>
                  Student: "{searchStudent}"
                </span>
              )}
              {filterOfferingId && (
                <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-full)', fontWeight: 600 }}>
                  Course: {courses.find((c) => c.id === filterOfferingId)?.course?.course_code || filterOfferingId}
                </span>
              )}
              {filterLevel && (
                <span style={{ backgroundColor: '#F0FDF4', color: '#166534', padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-full)', fontWeight: 600 }}>
                  Level {filterLevel}
                </span>
              )}
              {filterSemester && (
                <span style={{ backgroundColor: '#EDE9FE', color: '#6D28D9', padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-full)', fontWeight: 600 }}>
                  Semester {filterSemester}
                </span>
              )}
              {filterDate && (
                <span style={{ backgroundColor: '#FEF3C7', color: '#92400E', padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-full)', fontWeight: 600 }}>
                  Date: {filterDate}
                </span>
              )}
            </div>
          )}
        </form>
      </div>

      {/* View Switcher & Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', backgroundColor: '#F1F5F9', padding: '0.25rem', borderRadius: 'var(--radius-md)' }}>
          <button
            onClick={() => setHistoryViewMode('sessions')}
            style={{
              padding: '0.45rem 1rem',
              borderRadius: '6px',
              border: 'none',
              fontSize: '0.825rem',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor: historyViewMode === 'sessions' ? 'white' : 'transparent',
              color: historyViewMode === 'sessions' ? 'var(--primary-color)' : 'var(--text-secondary)',
              boxShadow: historyViewMode === 'sessions' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <Calendar size={14} /> Class Sessions ({historySessions.length})
          </button>
          <button
            onClick={() => setHistoryViewMode('records')}
            style={{
              padding: '0.45rem 1rem',
              borderRadius: '6px',
              border: 'none',
              fontSize: '0.825rem',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor: historyViewMode === 'records' ? 'white' : 'transparent',
              color: historyViewMode === 'records' ? 'var(--primary-color)' : 'var(--text-secondary)',
              boxShadow: historyViewMode === 'records' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <Users size={14} /> Student Check-In Records ({studentRecords.length}{recordsTruncated && recordsTotalCount ? ` of ${recordsTotalCount}` : ''})
          </button>
        </div>

        {historyViewMode === 'records' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {recordsTruncated && recordsTotalCount && (
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Showing latest {studentRecords.length} of {recordsTotalCount} — narrow filters to view older records
              </span>
            )}
            <button
              onClick={exportFilteredRecordsCsv}
              className="btn btn-secondary"
              style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <FileDown size={14} /> Export Check-in Records (CSV)
            </button>
          </div>
        )}
      </div>

      {historyViewMode === 'sessions' ? (
        isLoadingHistory ? (
          <div className="card" style={{ textAlign: 'center', padding: '4rem 2rem', color: 'var(--text-secondary)' }}>
            <RefreshCw size={32} className="animate-spin" style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
            <p>Loading attendance sessions...</p>
          </div>
        ) : historySessions.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
            <Calendar size={48} color="var(--text-secondary)" style={{ margin: '0 auto 1rem', opacity: 0.4 }} />
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>No Sessions Found</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '400px', margin: '0 auto 1rem' }}>
              {hasSessionFilters
                ? 'No class sessions match your selected filters. Try clearing or broadening your search.'
                : 'When you start a lecture session, it will be automatically recorded here.'}
            </p>
            {hasSessionFilters && (
              <button onClick={onReset} className="btn btn-secondary" style={{ fontSize: '0.85rem' }}>
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
                    <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Date & Day</th>
                    <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Course</th>
                    <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Level & Sem</th>
                    <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Time & Duration</th>
                    <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Status</th>
                    <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Attendance</th>
                    <th style={{ padding: '0.875rem 1.25rem', textAlign: 'right', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {historySessions.map((s) => {
                    const rate = s.enrolled > 0 ? Math.round((s.present / s.enrolled) * 100) : 0;
                    return (
                      <tr key={s.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Calendar size={16} color="var(--primary-color)" />
                            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                              {formatSessionDate(s.start_time)}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.15rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700, marginRight: '0.5rem' }}>
                            {s.course_code}
                          </span>
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{s.course_name}</span>
                        </td>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <span style={{ backgroundColor: '#F1F5F9', color: '#475569', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
                              L{s.level || 100}
                            </span>
                            <span style={{ backgroundColor: '#EDE9FE', color: '#6D28D9', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
                              Sem {s.semester || 1}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '1rem 1.25rem', color: 'var(--text-secondary)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Clock size={14} />
                            <span>{formatSessionTime(s.start_time)}</span>
                            {s.end_time && <span>– {formatSessionTime(s.end_time)}</span>}
                          </div>
                          {s.duration_min !== null && (
                            <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>{s.duration_min} mins</span>
                          )}
                        </td>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          {s.status === 'ACTIVE' ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#ECFDF5', color: '#059669', padding: '0.2rem 0.6rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 700 }}>
                              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#059669', animation: 'pulse 1.5s infinite' }} />
                              LIVE NOW
                            </span>
                          ) : (
                            <span style={{ backgroundColor: '#F1F5F9', color: '#64748B', padding: '0.2rem 0.6rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600 }}>
                              Completed
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{s.present}</span>
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>/ {s.enrolled || '—'} present</span>
                            {s.enrolled > 0 && (
                              <span style={{ fontSize: '0.75rem', color: rate >= 75 ? 'var(--success-color)' : 'var(--warning-color)', fontWeight: 700 }}>
                                ({rate}%)
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '0.875rem 1.25rem', textAlign: 'right' }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
                            <button onClick={() => onViewRoster(s.id)} className="btn btn-sm btn-secondary">
                              <Eye size={13} color="var(--primary-color)" /> View Roster
                            </button>
                            <button
                              onClick={() => onOpenSemesterExport(s.course_offering_id)}
                              className="btn btn-sm btn-soft"
                              title="Export complete semester broadsheet for this course"
                            >
                              <FileSpreadsheet size={13} /> Semester Sheet
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : isLoadingRecords ? (
        <div className="card" style={{ textAlign: 'center', padding: '4rem 2rem', color: 'var(--text-secondary)' }}>
          <RefreshCw size={32} className="animate-spin" style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
          <p>Loading student attendance records...</p>
        </div>
      ) : studentRecords.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
          <Users size={48} color="var(--text-secondary)" style={{ margin: '0 auto 1rem', opacity: 0.4 }} />
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>No Attendance Records Found</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '400px', margin: '0 auto 1rem' }}>
            No student check-in records matched your filters. Check spelling or try selecting another course, level, semester, or date.
          </p>
          {hasFilters && (
            <button onClick={onReset} className="btn btn-secondary" style={{ fontSize: '0.85rem' }}>
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
                  <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Student</th>
                  <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Course</th>
                  <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Level & Sem</th>
                  <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Session Date</th>
                  <th style={{ padding: '0.875rem 1.25rem', textAlign: 'left', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Verification</th>
                  <th style={{ padding: '0.875rem 1.25rem', textAlign: 'right', fontWeight: 700, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>Check-In Time</th>
                </tr>
              </thead>
              <tbody>
                {studentRecords.map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '0.875rem 1.25rem' }}>
                      <p style={{ fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>{r.student_name}</p>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0 0', fontFamily: 'monospace' }}>{r.index_number}</p>
                    </td>
                    <td style={{ padding: '0.875rem 1.25rem' }}>
                      <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.15rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700, marginRight: '0.5rem' }}>
                        {r.course_code}
                      </span>
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{r.course_name}</span>
                    </td>
                    <td style={{ padding: '0.875rem 1.25rem' }}>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <span style={{ backgroundColor: '#F1F5F9', color: '#475569', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
                          L{r.level || 100}
                        </span>
                        <span style={{ backgroundColor: '#EDE9FE', color: '#6D28D9', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
                          Sem {r.semester || 1}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '0.875rem 1.25rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                      {formatSessionDate(r.session_date)}
                    </td>
                    <td style={{ padding: '0.875rem 1.25rem' }}>
                      <span style={{ backgroundColor: '#ECFDF5', color: '#059669', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Check size={12} /> {r.method}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1.25rem', textAlign: 'right', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      {r.checked_in_at ? new Date(r.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
