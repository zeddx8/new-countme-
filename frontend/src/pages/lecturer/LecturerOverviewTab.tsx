import { BookOpen, CheckCircle, Clock, History, Play, Users } from 'lucide-react';
import type { SessionHistoryItem } from './types';

interface Props {
  courses: any[];
  isLoadingCourses: boolean;
  historySessions: SessionHistoryItem[];
  onStartSession: (course: { id: string; code: string }) => void;
}

export default function LecturerOverviewTab({
  courses,
  isLoadingCourses,
  historySessions,
  onStartSession,
}: Props) {
  const totalEnrolled = courses.reduce((sum, c) => sum + (Number(c.enrolled_count) || 0), 0);

  const endedWithEnrollment = historySessions.filter(
    (s) => s.status === 'ENDED' && s.enrolled > 0,
  );
  const avgAttendance = endedWithEnrollment.length > 0
    ? Math.round(
        (endedWithEnrollment.reduce((sum, s) => sum + s.present / s.enrolled, 0)
          / endedWithEnrollment.length) * 1000,
      ) / 10
    : null;

  const completedSessionsCount = historySessions.filter((s) => s.status === 'ENDED').length;

  return (
    <>
      <div className="stats-grid">
        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="stat-title">Enrolled Students</span>
            <Users size={20} color="var(--primary-color)" />
          </div>
          <span className="stat-value">{isLoadingCourses ? '—' : totalEnrolled}</span>
          <span style={{ fontSize: '0.75rem', color: 'var(--success-color)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            <CheckCircle size={14} /> Across {courses.length} assigned course{courses.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="stat-title">Avg. Attendance</span>
            <History size={20} color="var(--success-color)" />
          </div>
          <span className="stat-value">{avgAttendance !== null ? `${avgAttendance}%` : '—'}</span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            {endedWithEnrollment.length > 0
              ? `Across ${endedWithEnrollment.length} completed session${endedWithEnrollment.length === 1 ? '' : 's'}`
              : 'No completed sessions yet'}
          </span>
        </div>

        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="stat-title">Sessions Held</span>
            <Clock size={20} color="var(--accent-color)" />
          </div>
          <span className="stat-value">{completedSessionsCount}</span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            {courses.length > 0 ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                <BookOpen size={13} /> {courses.length} active offering{courses.length === 1 ? '' : 's'}
              </span>
            ) : 'No offerings assigned'}
          </span>
        </div>
      </div>

      <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '1.5rem' }}>Your Active Courses</h3>

      {isLoadingCourses ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading courses...</div>
      ) : courses.length === 0 ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>No courses assigned to you this semester.</div>
      ) : (
        <div className="courses-grid">
          {courses.map((offering) => (
            <div key={offering.id} className="course-card">
              <div className="course-header">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.25rem 0.75rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 600 }}>
                      {offering.course.course_code}
                    </span>
                    <h4 style={{ marginTop: '0.75rem', fontSize: '1.125rem', fontWeight: 700 }}>{offering.course.course_name}</h4>
                    <p style={{ marginTop: '0.35rem', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                      Level {offering.course.level} · Semester {offering.course.semester}
                    </p>
                  </div>
                </div>
              </div>
              <div className="course-body">
                <div>
                  <p style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                    <Users size={16} /> {offering.enrolled_count || 0} Enrolled
                  </p>
                  <p style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '0.5rem' }}>
                    <Clock size={16} /> {offering.semester} {offering.academic_year}
                  </p>
                </div>
                <button
                  onClick={() => onStartSession({ id: offering.id, code: offering.course.course_code })}
                  className="btn btn-primary"
                  style={{ padding: '0.5rem 1rem', display: 'flex', gap: '0.5rem', borderRadius: 'var(--radius-full)' }}
                >
                  <Play size={16} /> Start
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
