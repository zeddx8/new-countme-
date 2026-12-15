import { BookOpen, Clock, Play, Users } from 'lucide-react';

interface Props {
  courses: any[];
  isLoadingCourses: boolean;
  onStartSession: (course: { id: string; code: string }) => void;
}

export default function LecturerCoursesTab({ courses, isLoadingCourses, onStartSession }: Props) {
  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0 }}>My Courses</h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
          Your teaching assignments, organized by course level and semester.
        </p>
      </div>
      {isLoadingCourses ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>Loading your courses...</div>
      ) : courses.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
          <BookOpen size={40} style={{ margin: '0 auto 0.75rem', opacity: 0.5 }} />
          No courses have been assigned to you yet.
        </div>
      ) : (
        <div className="courses-grid">
          {courses.map((offering) => (
            <div key={offering.id} className="course-card">
              <div className="course-header">
                <span style={{ backgroundColor: '#E0F2FE', color: 'var(--primary-color)', padding: '0.25rem 0.75rem', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 600 }}>
                  {offering.course.course_code}
                </span>
                <h3 style={{ margin: '0.75rem 0 0.35rem', fontSize: '1.125rem', fontWeight: 700 }}>
                  {offering.course.course_name}
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
                  Level {offering.course.level} · Semester {offering.course.semester}
                </p>
              </div>
              <div className="course-body">
                <div>
                  <p style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                    <Users size={16} /> {offering.enrolled_count || 0} Enrolled
                  </p>
                  <p style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '0.5rem' }}>
                    <Clock size={16} /> {offering.academic_year}
                  </p>
                </div>
                <button
                  onClick={() => onStartSession({ id: offering.id, code: offering.course.course_code })}
                  className="btn btn-primary"
                  style={{ padding: '0.5rem 1rem', display: 'flex', gap: '0.5rem', borderRadius: 'var(--radius-full)' }}
                >
                  <Play size={16} /> Start Class
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
