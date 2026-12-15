import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Award, BarChart2, BookOpen, RefreshCw, Sparkles, TrendingUp, Users } from 'lucide-react';
import api from '../../lib/api';
import AnalyticsPage from '../AnalyticsPage';

interface OfferingCorrelationSummary {
  offering_id: string;
  course_code: string;
  course_name: string;
  department: string;
  lecturer_name: string;
  semester: number | string;
  academic_year: string;
  student_count: number;
  avg_score: number;
  avg_attendance: number | null;
  pass_rate: number;
  at_risk: number;
  r: number | null;
  r_squared: number | null;
  strength: string | null;
  direction: string | null;
}

interface CorrelationSummaryResponse {
  overall: {
    offerings_with_results: number;
    total_student_records: number;
    avg_score: number | null;
    avg_attendance: number | null;
    pass_rate: number | null;
    at_risk: number;
    correlation: {
      r: number | null;
      r_squared: number | null;
      strength: string | null;
      direction: string | null;
      insight: string | null;
      sample_size: number;
    };
  };
  offerings: OfferingCorrelationSummary[];
}

interface AdminOfferingRow {
  id: string;
  course_code: string;
  course_name: string;
  department: string;
  lecturer_name: string;
  semester: number | string;
  academic_year: string;
  results_count?: number;
}

const STRENGTH_STYLES: Record<string, { bg: string; color: string }> = {
  Strong: { bg: '#DCFCE7', color: '#166534' },
  Moderate: { bg: '#DBEAFE', color: '#1E40AF' },
  Weak: { bg: '#FEF9C3', color: '#854D0E' },
  Negligible: { bg: '#F1F5F9', color: '#475569' },
};

export default function AdminAnalyticsTab() {
  const [summary, setSummary] = useState<CorrelationSummaryResponse | null>(null);
  const [offerings, setOfferings] = useState<AdminOfferingRow[]>([]);
  const [selectedOfferingId, setSelectedOfferingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [summaryRes, offeringsRes] = await Promise.all([
        api.get('/admin/analytics/correlation'),
        api.get('/admin/offerings?limit=200'),
      ]);
      const summaryData: CorrelationSummaryResponse = summaryRes.data;
      setSummary(summaryData);
      setOfferings(Array.isArray(offeringsRes.data) ? offeringsRes.data : []);
      if (summaryData.offerings.length > 0) {
        setSelectedOfferingId((current) => current || summaryData.offerings[0].offering_id);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to load attendance vs. results analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const normalizedCourses = useMemo(
    () =>
      offerings.map((o) => ({
        id: o.id,
        semester: o.semester,
        academic_year: o.academic_year,
        lecturer_name: o.lecturer_name,
        course: {
          course_code: o.course_code,
          course_name: o.course_name,
        },
      })),
    [offerings]
  );

  if (loading) {
    return (
      <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        <RefreshCw size={28} className="animate-spin" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
        Loading attendance and results correlation analytics...
      </div>
    );
  }

  const overall = summary?.overall;
  const overallCorr = overall?.correlation;

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '2rem', maxWidth: '1150px' }}>
      {error && (
        <div role="alert" style={{ padding: '0.9rem 1rem', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', fontSize: '0.875rem', fontWeight: 600 }}>
          {error}
        </div>
      )}

      {overall && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                Attendance &amp; Results Correlation
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
                Institution-wide and course-level relationship between lecture attendance and exam scores.
              </p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={loadData}>
              <RefreshCw size={15} /> Refresh
            </button>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="stat-title">Courses With Results</span>
                <BookOpen size={20} color="var(--primary-color)" />
              </div>
              <span className="stat-value">{overall.offerings_with_results}</span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {overall.total_student_records} student result records
              </span>
            </div>

            <div className="stat-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="stat-title">Mean Exam Score</span>
                <Award size={20} color="var(--success-color)" />
              </div>
              <span className="stat-value">{overall.avg_score !== null ? `${overall.avg_score}%` : '—'}</span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Pass rate: {overall.pass_rate !== null ? `${overall.pass_rate}%` : '—'}
              </span>
            </div>

            <div className="stat-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="stat-title">Mean Attendance</span>
                <Users size={20} color="var(--accent-color)" />
              </div>
              <span className="stat-value">{overall.avg_attendance !== null ? `${overall.avg_attendance}%` : '—'}</span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {overall.at_risk} record(s) below 75%
              </span>
            </div>

            <div className="stat-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="stat-title">Overall Pearson r</span>
                <TrendingUp size={20} color="#1976D2" />
              </div>
              <span className="stat-value">{overallCorr?.r !== null && overallCorr?.r !== undefined ? overallCorr.r : '—'}</span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {overallCorr?.strength
                  ? `${overallCorr.strength} ${overallCorr.direction} (${Math.round((overallCorr.r_squared || 0) * 100)}% variance)`
                  : 'Need ≥ 3 records with attendance'}
              </span>
            </div>
          </div>

          {overallCorr?.insight && (
            <div style={{ backgroundColor: '#F0F9FF', border: '1px solid #BAE6FD', borderRadius: 'var(--radius-lg)', padding: '1rem 1.25rem', display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
              <Sparkles size={20} color="#0284C7" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ fontSize: '0.9rem', color: '#0C4A6E', lineHeight: 1.5 }}>
                <strong>Overall Statistical Summary: </strong>{overallCorr.insight}
              </div>
            </div>
          )}

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '1.15rem 1.5rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BarChart2 size={18} color="var(--primary-color)" />
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Course Correlation Breakdown</h3>
            </div>
            {summary.offerings.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                No lecturers have uploaded exam results yet. Once results are uploaded, course correlation metrics will appear here.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '780px', fontSize: '0.875rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#F8FAFC', textAlign: 'left', color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      <th style={{ padding: '0.85rem 1rem' }}>Course</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Lecturer</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Students</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Avg Score</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Avg Attendance</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Pearson r</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Strength</th>
                      <th style={{ padding: '0.85rem 1rem' }}>At-Risk</th>
                      <th style={{ padding: '0.85rem 1rem' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.offerings.map((item) => {
                      const badge = item.strength ? STRENGTH_STYLES[item.strength] || STRENGTH_STYLES.Negligible : null;
                      const isSelected = selectedOfferingId === item.offering_id;
                      return (
                        <tr
                          key={item.offering_id}
                          style={{
                            borderTop: '1px solid #F1F5F9',
                            backgroundColor: isSelected ? '#F0F9FF' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <strong>{item.course_code}</strong>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                              {item.course_name} · Sem {item.semester} ({item.academic_year})
                            </div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            {item.lecturer_name}
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{item.department}</div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>{item.student_count}</td>
                          <td style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>{item.avg_score}%</td>
                          <td style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>
                            {item.avg_attendance !== null ? `${item.avg_attendance}%` : '—'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', fontFamily: 'var(--font-data)', fontWeight: 700 }}>
                            {item.r !== null ? item.r : '—'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            {badge ? (
                              <span style={{ backgroundColor: badge.bg, color: badge.color, padding: '0.2rem 0.6rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 700 }}>
                                {item.strength}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>N/A</span>
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            {item.at_risk > 0 ? (
                              <span style={{ color: 'var(--error-color)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                <AlertTriangle size={14} /> {item.at_risk}
                              </span>
                            ) : (
                              '0'
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                            <button
                              type="button"
                              className={isSelected ? 'btn btn-primary' : 'btn btn-secondary'}
                              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
                              onClick={() => setSelectedOfferingId(item.offering_id)}
                            >
                              {isSelected ? 'Viewing' : 'Inspect'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <AnalyticsPage
        courses={normalizedCourses}
        readOnly
        initialOfferingId={selectedOfferingId}
      />
    </div>
  );
}
