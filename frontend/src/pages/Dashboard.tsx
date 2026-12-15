import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  BarChart2,
  BookOpen,
  Fingerprint,
  History,
  LayoutDashboard,
  LogOut,
  MessageSquareWarning,
  MoreHorizontal,
  Settings,
  X,
} from 'lucide-react';
import api from '../lib/api';
import AnalyticsPage from './AnalyticsPage';
import AttendanceAppealsTab from './AttendanceAppealsTab';
import LecturerCoursesTab from './lecturer/LecturerCoursesTab';
import LecturerHistoryTab from './lecturer/LecturerHistoryTab';
import LecturerOverviewTab from './lecturer/LecturerOverviewTab';
import LecturerSettingsTab from './lecturer/LecturerSettingsTab';
import SemesterBroadsheetModal from './lecturer/SemesterBroadsheetModal';
import SessionModal from './lecturer/SessionModal';
import SessionRosterModal from './lecturer/SessionRosterModal';
import { getGreeting } from './lecturer/formatters';
import type {
  ActiveSessionState,
  LecturerPreferences,
  LecturerProfile,
  SessionConfig,
  SessionHistoryItem,
  SessionRosterPayload,
  StudentRecordItem,
} from './lecturer/types';
import ExamClearanceTab from './admin/ExamClearanceTab';

export default function Dashboard() {
  const navigate = useNavigate();
  const [activeSession, setActiveSession] = useState<ActiveSessionState | null>(null);
  const [qrToken, setQrToken] = useState('');
  const [countdown, setCountdown] = useState(15);
  const [livePresentCount, setLivePresentCount] = useState<number | null>(null);
  const [liveEnrolledCount, setLiveEnrolledCount] = useState<number | null>(null);
  const [manualStudentId, setManualStudentId] = useState('');
  const [manualAttendanceReason, setManualAttendanceReason] = useState('');
  const [manualAttendanceMessage, setManualAttendanceMessage] = useState('');
  const [isRecordingManualAttendance, setIsRecordingManualAttendance] = useState(false);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [courses, setCourses] = useState<any[]>([]);
  const [isLoadingCourses, setIsLoadingCourses] = useState(true);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState(() => sessionStorage.getItem('userEmail') || '');

  // Geofence & modal states
  const [isConfiguringSession, setIsConfiguringSession] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [sessionConfig, setSessionConfig] = useState<SessionConfig>({ lat: 0, lng: 0, radius: 50, requireLocation: true });
  const [gpsWarning, setGpsWarning] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isStartingSession, setIsStartingSession] = useState(false);
  const rotatingRef = useRef(false);

  // Settings state
  const [profile, setProfile] = useState<LecturerProfile>(() => {
    const saved = sessionStorage.getItem('countme_profile');
    if (saved) return JSON.parse(saved);
    const storedName = sessionStorage.getItem('userName') || 'Lecturer';
    const parts = storedName.split(' ');
    return { firstName: parts[0] || 'Lecturer', lastName: parts.slice(1).join(' ') };
  });
  const [draftProfile, setDraftProfile] = useState(profile);
  const [preferences, setPreferences] = useState<LecturerPreferences>(() => {
    const saved = sessionStorage.getItem('countme_preferences');
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        radius: Number(parsed.radius) || 50,
        qrSpeed: Number(parsed.qrSpeed) || 15,
        requireLocation: parsed.requireLocation !== undefined ? Boolean(parsed.requireLocation) : true,
      };
    }
    return { radius: 50, qrSpeed: 15, requireLocation: true };
  });
  const [draftPreferences, setDraftPreferences] = useState(preferences);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  // History & records state
  const [historySessions, setHistorySessions] = useState<SessionHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [selectedSessionAttendance, setSelectedSessionAttendance] = useState<SessionRosterPayload | null>(null);
  const [searchStudent, setSearchStudent] = useState('');
  const [filterOfferingId, setFilterOfferingId] = useState('');
  const [filterLevel, setFilterLevel] = useState('');
  const [filterSemester, setFilterSemester] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [historyViewMode, setHistoryViewMode] = useState<'sessions' | 'records'>('sessions');
  const [studentRecords, setStudentRecords] = useState<StudentRecordItem[]>([]);
  const [recordsTotalCount, setRecordsTotalCount] = useState<number | null>(null);
  const [recordsTruncated, setRecordsTruncated] = useState(false);
  const [isLoadingRecords, setIsLoadingRecords] = useState(false);

  // Semester export modal state
  const [isSemesterModalOpen, setIsSemesterModalOpen] = useState(false);
  const [semesterOfferingId, setSemesterOfferingId] = useState('');
  const [semesterData, setSemesterData] = useState<any>(null);
  const [isLoadingSemesterData, setIsLoadingSemesterData] = useState(false);

  const fetchFilteredHistory = useCallback(async (customParams?: Record<string, string>) => {
    setIsLoadingHistory(true);
    try {
      const p = customParams ?? {
        date: filterDate,
        offering_id: filterOfferingId,
        level: filterLevel,
        semester: filterSemester,
      };
      const params: Record<string, string> = {};
      if (p.date) params.date = p.date;
      if (p.offering_id) params.offering_id = p.offering_id;
      if (p.level) params.level = p.level;
      if (p.semester) params.semester = p.semester;
      const res = await api.get('/sessions/history', { params });
      setHistorySessions(res.data);
    } catch {
      setBannerMessage('Failed to load session history.');
    } finally {
      setIsLoadingHistory(false);
    }
  }, [filterDate, filterOfferingId, filterLevel, filterSemester]);

  const fetchFilteredRecords = useCallback(async (customParams?: Record<string, string>) => {
    setIsLoadingRecords(true);
    try {
      const p = customParams ?? {
        search: searchStudent,
        date: filterDate,
        offering_id: filterOfferingId,
        level: filterLevel,
        semester: filterSemester,
      };
      const params: Record<string, string> = {};
      if (p.search) params.search = p.search;
      if (p.date) params.date = p.date;
      if (p.offering_id) params.offering_id = p.offering_id;
      if (p.level) params.level = p.level;
      if (p.semester) params.semester = p.semester;
      const res = await api.get('/sessions/records', { params });
      setStudentRecords(res.data);
      const totalHeader = res.headers?.['x-total-count'];
      setRecordsTotalCount(totalHeader ? Number(totalHeader) : null);
      setRecordsTruncated(res.headers?.['x-truncated'] === 'true');
    } catch {
      setBannerMessage('Failed to load student attendance records.');
    } finally {
      setIsLoadingRecords(false);
    }
  }, [searchStudent, filterDate, filterOfferingId, filterLevel, filterSemester]);

  useEffect(() => {
    const loadInitial = async () => {
      try {
        const [coursesRes, historyRes] = await Promise.all([
          api.get('/courses'),
          api.get('/sessions/history'),
        ]);
        setCourses(coursesRes.data);
        setHistorySessions(historyRes.data);
      } catch {
        setBannerMessage('Unable to load your courses right now.');
      } finally {
        setIsLoadingCourses(false);
      }
    };
    loadInitial();

    api.get('/me').then((res) => {
      const me = res.data;
      if (!me) return;
      if (me.email) {
        setUserEmail(me.email);
        sessionStorage.setItem('userEmail', me.email);
      }
      if (me.name) {
        sessionStorage.setItem('userName', me.name);
        const parts = String(me.name).trim().split(/\s+/);
        const nextProfile = { firstName: parts[0] || 'Lecturer', lastName: parts.slice(1).join(' ') };
        setProfile(nextProfile);
        setDraftProfile(nextProfile);
        sessionStorage.setItem('countme_profile', JSON.stringify(nextProfile));
      }
      if (me.preferences && (me.preferences.default_radius || me.preferences.default_qr_ttl || me.preferences.require_location !== undefined)) {
        const synced: LecturerPreferences = {
          radius: Number(me.preferences.default_radius) || 50,
          qrSpeed: Number(me.preferences.default_qr_ttl) || 15,
          requireLocation: me.preferences.require_location !== undefined ? Boolean(me.preferences.require_location) : true,
        };
        setPreferences(synced);
        setDraftPreferences(synced);
        sessionStorage.setItem('countme_preferences', JSON.stringify(synced));
      } else if (!sessionStorage.getItem('countme_preferences')) {
        api.get('/settings/defaults').then((defaultsRes) => {
          if (defaultsRes.data) {
            const synced: LecturerPreferences = {
              radius: Number(defaultsRes.data.default_radius) || 50,
              qrSpeed: Number(defaultsRes.data.default_qr_ttl) || 15,
              requireLocation: defaultsRes.data.require_location !== undefined ? Boolean(defaultsRes.data.require_location) : true,
            };
            setPreferences(synced);
            setDraftPreferences(synced);
          }
        }).catch(() => {});
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (activeTab === 'history') {
      fetchFilteredHistory();
      fetchFilteredRecords();
    }
  }, [activeTab, fetchFilteredHistory, fetchFilteredRecords]);

  // Countdown tick (pure state update)
  useEffect(() => {
    if (!activeSession?.sessionId || isConfiguringSession) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeSession?.sessionId, isConfiguringSession]);

  // Rotate QR token cleanly when countdown hits 0
  useEffect(() => {
    const sessionId = activeSession?.sessionId;
    if (!sessionId || isConfiguringSession || countdown > 0 || rotatingRef.current) return;

    rotatingRef.current = true;
    const ttl = preferences.qrSpeed || 15;
    api.post(`/sessions/${sessionId}/rotate-qr`, { qr_ttl: ttl })
      .then((res) => {
        setQrToken(res.data.qr_token.signature);
        setCountdown(ttl);
      })
      .catch(() => {
        setCountdown(ttl);
      })
      .finally(() => {
        rotatingRef.current = false;
      });
  }, [countdown, activeSession?.sessionId, isConfiguringSession, preferences.qrSpeed]);

  // Poll live attendance count while a session is active
  useEffect(() => {
    const sessionId = activeSession?.sessionId;
    if (!sessionId || isConfiguringSession) return;

    const pollAttendance = () => {
      api.get(`/sessions/${sessionId}/attendance`)
        .then((res) => {
          setLivePresentCount(res.data.records?.length ?? 0);
          setLiveEnrolledCount(res.data.session?.enrolled_count ?? null);
        })
        .catch(() => {});
    };

    pollAttendance();
    const timer = window.setInterval(pollAttendance, 5000);
    return () => window.clearInterval(timer);
  }, [activeSession?.sessionId, isConfiguringSession]);

  const viewSessionAttendance = async (sessionId: string) => {
    try {
      const res = await api.get(`/sessions/${sessionId}/attendance`);
      setSelectedSessionAttendance(res.data);
    } catch {
      setBannerMessage('Failed to load attendance records for this session.');
    }
  };

  const loadSemesterReport = async (offeringId: string) => {
    if (!offeringId) return;
    setSemesterOfferingId(offeringId);
    setIsLoadingSemesterData(true);
    try {
      const res = await api.get(`/offerings/${offeringId}/attendance/semester`);
      setSemesterData(res.data);
    } catch {
      setBannerMessage('Failed to load semester attendance report.');
    } finally {
      setIsLoadingSemesterData(false);
    }
  };

  const openSemesterExportModal = (offeringId?: string) => {
    setIsSemesterModalOpen(true);
    const targetId = offeringId || (courses.length > 0 ? courses[0].id : '');
    if (targetId) loadSemesterReport(targetId);
  };

  const handleLogout = async () => {
    try { await api.post('/logout'); } catch {}
    sessionStorage.removeItem('role');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('userId');
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('userEmail');
    sessionStorage.removeItem('department');
    sessionStorage.removeItem('countme_profile');
    sessionStorage.removeItem('countme_preferences');
    navigate('/');
  };

  const handleSavePreferences = async () => {
    const fullName = [draftProfile.firstName.trim(), draftProfile.lastName.trim()].filter(Boolean).join(' ');
    if (!fullName) {
      setSaveError('Please enter your first or last name.');
      return;
    }
    setIsSaving(true);
    setSaveSuccess(false);
    setSaveError('');
    try {
      const res = await api.patch('/me/preferences', {
        name: fullName,
        default_radius: draftPreferences.radius,
        default_qr_ttl: draftPreferences.qrSpeed,
        require_location: draftPreferences.requireLocation,
      });
      const savedName = res.data?.name || fullName;
      const parts = String(savedName).trim().split(/\s+/);
      const nextProfile = { firstName: parts[0] || 'Lecturer', lastName: parts.slice(1).join(' ') };
      const nextPrefs: LecturerPreferences = {
        radius: Number(res.data?.preferences?.default_radius) || draftPreferences.radius,
        qrSpeed: Number(res.data?.preferences?.default_qr_ttl) || draftPreferences.qrSpeed,
        requireLocation: res.data?.preferences?.require_location !== undefined
          ? Boolean(res.data.preferences.require_location)
          : draftPreferences.requireLocation,
      };
      setProfile(nextProfile);
      setDraftProfile(nextProfile);
      setPreferences(nextPrefs);
      setDraftPreferences(nextPrefs);
      sessionStorage.setItem('userName', savedName);
      sessionStorage.setItem('countme_profile', JSON.stringify(nextProfile));
      sessionStorage.setItem('countme_preferences', JSON.stringify(nextPrefs));
      setSaveSuccess(true);
      window.setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error: any) {
      setSaveError(error.response?.data?.message || 'Unable to save settings right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const startSession = (course: { id: string; code: string }) => {
    setActiveSession(course);
    setManualStudentId('');
    setManualAttendanceReason('');
    setManualAttendanceMessage('');
    setLivePresentCount(null);
    setLiveEnrolledCount(null);
    setGpsWarning(null);
    setIsConfiguringSession(true);
    setSessionConfig({
      lat: 5.5545,
      lng: -0.1902,
      radius: preferences.radius || 50,
      requireLocation: preferences.requireLocation !== undefined ? preferences.requireLocation : true,
    });

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setSessionConfig((prev) => ({ ...prev, lat: position.coords.latitude, lng: position.coords.longitude }));
          setGpsWarning(null);
        },
        () => {
          setGpsWarning('Live GPS was not acquired automatically. Campus fallback coordinates are loaded—click "Fetch Current Location" before starting if needed.');
        },
        { enableHighAccuracy: false, timeout: 4000 },
      );
    } else {
      setGpsWarning('Browser geolocation is unavailable. Campus fallback coordinates are loaded.');
    }
  };

  const getLocation = () => {
    setIsLocating(true);
    setGpsWarning(null);
    if (!navigator.geolocation) {
      setGpsWarning('Geolocation is not supported by your browser. Campus fallback coordinates remain active.');
      setSessionConfig((prev) => ({ ...prev, lat: 5.5545, lng: -0.1902 }));
      setIsLocating(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setSessionConfig((prev) => ({ ...prev, lat: position.coords.latitude, lng: position.coords.longitude }));
        setGpsWarning(null);
        setIsLocating(false);
      },
      () => {
        setGpsWarning('Live device GPS could not be read or permission was dismissed. Campus fallback coordinates remain active.');
        setSessionConfig((prev) => ({ ...prev, lat: 5.5545, lng: -0.1902 }));
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const launchQrCode = async () => {
    if (!activeSession) return;
    setIsStartingSession(true);
    const ttl = preferences.qrSpeed || 15;
    try {
      const response = await api.post('/sessions/start', {
        course_offering_id: activeSession.id,
        latitude: sessionConfig.lat || 5.5545,
        longitude: sessionConfig.lng || -0.1902,
        allowed_radius: sessionConfig.radius || 50,
        qr_ttl: ttl,
        require_location: sessionConfig.requireLocation,
      });
      setActiveSession({ ...activeSession, sessionId: response.data.session.id });
      setQrToken(response.data.qr_token.signature);
      setIsConfiguringSession(false);
      setCountdown(ttl);
    } catch (error: any) {
      setBannerMessage(error.response?.data?.message || 'Failed to start session. Please try again.');
    } finally {
      setIsStartingSession(false);
    }
  };

  const endSession = async () => {
    const endedSessionId = activeSession?.sessionId;
    if (endedSessionId) {
      try { await api.post(`/sessions/${endedSessionId}/end`); } catch {}
    }
    setActiveSession(null);
    setIsConfiguringSession(false);
    setIsMinimized(false);
    setQrToken('');
    setLivePresentCount(null);
    setLiveEnrolledCount(null);

    if (endedSessionId) {
      setActiveTab('history');
      viewSessionAttendance(endedSessionId);
      fetchFilteredHistory();
    }
  };

  const recordManualAttendance = async () => {
    if (!activeSession?.sessionId || !manualStudentId.trim() || !manualAttendanceReason.trim()) return;
    setIsRecordingManualAttendance(true);
    setManualAttendanceMessage('');
    try {
      const response = await api.post(`/sessions/${activeSession.sessionId}/attendance/manual`, {
        index_number: manualStudentId.trim(),
        reason: manualAttendanceReason.trim(),
      });
      setManualAttendanceMessage(response.data.message);
      setManualStudentId('');
      setManualAttendanceReason('');
      setLivePresentCount((c) => (c !== null ? c + 1 : 1));
    } catch (error: any) {
      setManualAttendanceMessage(error.response?.data?.message || 'Unable to record manual attendance.');
    } finally {
      setIsRecordingManualAttendance(false);
    }
  };

  const handleSearchAttendance = (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (searchStudent.trim()) setHistoryViewMode('records');
    fetchFilteredHistory();
    fetchFilteredRecords();
  };

  const handleResetFilters = () => {
    setSearchStudent('');
    setFilterOfferingId('');
    setFilterLevel('');
    setFilterSemester('');
    setFilterDate('');
    fetchFilteredHistory({ date: '', offering_id: '', level: '', semester: '' });
    fetchFilteredRecords({ search: '', date: '', offering_id: '', level: '', semester: '' });
  };

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="sidebar-header" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem', color: 'var(--primary-color)' }}>
          <Fingerprint size={32} />
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1 }}>CountMe</h2>
            <p style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Lecturer Portal
            </p>
            {sessionStorage.getItem('department') && (
              <p style={{ fontSize: '0.6rem', color: 'var(--accent-color)', fontWeight: 700, textTransform: 'uppercase', marginTop: '0.1rem' }}>
                {sessionStorage.getItem('department')} Dept
              </p>
            )}
          </div>
        </div>

        <nav className="sidebar-nav">
          <button className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
            <LayoutDashboard size={20} /><span>Dashboard</span>
          </button>
          <button className={`nav-item ${activeTab === 'courses' ? 'active' : ''}`} onClick={() => setActiveTab('courses')}>
            <BookOpen size={20} /><span>Courses</span>
          </button>
          <button className={`nav-item ${activeTab === 'analytics' ? 'active' : ''}`} onClick={() => setActiveTab('analytics')}>
            <BarChart2 size={20} /><span>Analytics</span>
          </button>
          <button className={`nav-item ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}>
            <History size={20} /><span>Attendance Records</span>
          </button>
          <button className={`nav-item ${activeTab === 'appeals' ? 'active' : ''}`} onClick={() => setActiveTab('appeals')}>
            <MessageSquareWarning size={20} /><span>Review Requests</span>
          </button>
          <button className={`nav-item ${activeTab === 'clearance' ? 'active' : ''}`} onClick={() => setActiveTab('clearance')}>
            <Award size={20} /><span>Exam Clearance</span>
          </button>
          <button className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => setActiveTab('settings')}>
            <Settings size={20} /><span>Settings</span>
          </button>
        </nav>

        <nav className="lecturer-mobile-nav" aria-label="Primary navigation">
          <button className={`lecturer-mobile-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => { setActiveTab('dashboard'); setIsMobileMenuOpen(false); }} aria-current={activeTab === 'dashboard' ? 'page' : undefined}>
            <LayoutDashboard size={20} /><span>Home</span>
          </button>
          <button className={`lecturer-mobile-nav-item ${activeTab === 'courses' ? 'active' : ''}`} onClick={() => { setActiveTab('courses'); setIsMobileMenuOpen(false); }} aria-current={activeTab === 'courses' ? 'page' : undefined}>
            <BookOpen size={20} /><span>Courses</span>
          </button>
          <button className={`lecturer-mobile-nav-item ${activeTab === 'history' ? 'active' : ''}`} onClick={() => { setActiveTab('history'); setIsMobileMenuOpen(false); }} aria-current={activeTab === 'history' ? 'page' : undefined}>
            <History size={20} /><span>Records</span>
          </button>
          <button className={`lecturer-mobile-nav-item ${isMobileMenuOpen || ['analytics', 'appeals', 'clearance', 'settings'].includes(activeTab) ? 'active' : ''}`} onClick={() => setIsMobileMenuOpen((open) => !open)} aria-expanded={isMobileMenuOpen} aria-haspopup="menu">
            <MoreHorizontal size={20} /><span>More</span>
          </button>
          {isMobileMenuOpen && (
            <div className="lecturer-mobile-menu" role="menu" aria-label="More navigation">
              <button className={`lecturer-mobile-menu-item ${activeTab === 'analytics' ? 'active' : ''}`} onClick={() => { setActiveTab('analytics'); setIsMobileMenuOpen(false); }} role="menuitem">
                <BarChart2 size={20} /><span>Analytics</span>
              </button>
              <button className={`lecturer-mobile-menu-item ${activeTab === 'appeals' ? 'active' : ''}`} onClick={() => { setActiveTab('appeals'); setIsMobileMenuOpen(false); }} role="menuitem">
                <MessageSquareWarning size={20} /><span>Review Requests</span>
              </button>
              <button className={`lecturer-mobile-menu-item ${activeTab === 'clearance' ? 'active' : ''}`} onClick={() => { setActiveTab('clearance'); setIsMobileMenuOpen(false); }} role="menuitem">
                <Award size={20} /><span>Exam Clearance</span>
              </button>
              <button className={`lecturer-mobile-menu-item ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => { setActiveTab('settings'); setIsMobileMenuOpen(false); }} role="menuitem">
                <Settings size={20} /><span>Settings</span>
              </button>
              <button className="lecturer-mobile-menu-item lecturer-mobile-menu-logout" onClick={handleLogout} role="menuitem">
                <LogOut size={20} /><span>Sign Out</span>
              </button>
            </div>
          )}
        </nav>

        <div className="sidebar-footer" style={{ marginTop: 'auto', borderTop: '1px solid #E2E8F0', paddingTop: '1.5rem' }}>
          <button className="nav-item nav-danger" onClick={handleLogout} style={{ width: '100%' }}>
            <LogOut size={20} /><span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="header">
          <div className="header-greeting">
            <h1>{getGreeting()}, {profile.firstName} {profile.lastName}</h1>
            <p className="desktop-only">Here&apos;s your schedule for today.</p>
          </div>
          <div className="header-profile">
            <div className="header-profile-text desktop-only">
              <p className="profile-name">{profile.firstName} {profile.lastName}</p>
              <p className="profile-role">{sessionStorage.getItem('department') ? `${sessionStorage.getItem('department')} Dept` : 'Lecturer'}</p>
            </div>
            <div className="profile-avatar">{profile.firstName[0]}{profile.lastName[0] || ''}</div>
            <button className="mobile-logout-btn" onClick={handleLogout} aria-label="Sign out">
              <LogOut size={20} />
            </button>
          </div>
        </header>

        <div className="content-body animate-fade-in">
          {bannerMessage && (
            <div role="alert" style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.85rem 1rem', borderRadius: '10px', marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', fontWeight: 600 }}>
                <AlertCircle size={16} /> {bannerMessage}
              </span>
              <button type="button" onClick={() => setBannerMessage(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#991B1B' }} aria-label="Dismiss message">
                <X size={16} />
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <LecturerOverviewTab
              courses={courses}
              isLoadingCourses={isLoadingCourses}
              historySessions={historySessions}
              onStartSession={startSession}
            />
          )}

          {activeTab === 'courses' && (
            <LecturerCoursesTab
              courses={courses}
              isLoadingCourses={isLoadingCourses}
              onStartSession={startSession}
            />
          )}

          {activeTab === 'analytics' && <AnalyticsPage courses={courses} />}
          {activeTab === 'clearance' && <ExamClearanceTab />}

          {activeTab === 'appeals' && <AttendanceAppealsTab />}

          {activeTab === 'history' && (
            <>
              <LecturerHistoryTab
                courses={courses}
                historySessions={historySessions}
                studentRecords={studentRecords}
                recordsTotalCount={recordsTotalCount}
                recordsTruncated={recordsTruncated}
                isLoadingHistory={isLoadingHistory}
                isLoadingRecords={isLoadingRecords}
                searchStudent={searchStudent}
                setSearchStudent={setSearchStudent}
                filterOfferingId={filterOfferingId}
                setFilterOfferingId={setFilterOfferingId}
                filterLevel={filterLevel}
                setFilterLevel={setFilterLevel}
                filterSemester={filterSemester}
                setFilterSemester={setFilterSemester}
                filterDate={filterDate}
                setFilterDate={setFilterDate}
                historyViewMode={historyViewMode}
                setHistoryViewMode={setHistoryViewMode}
                onSearch={handleSearchAttendance}
                onReset={handleResetFilters}
                onRefresh={() => { fetchFilteredHistory(); fetchFilteredRecords(); }}
                onViewRoster={viewSessionAttendance}
                onOpenSemesterExport={openSemesterExportModal}
                onNotify={setBannerMessage}
              />

              {selectedSessionAttendance && (
                <SessionRosterModal
                  roster={selectedSessionAttendance}
                  courses={courses}
                  onClose={() => setSelectedSessionAttendance(null)}
                  onOpenSemesterExport={openSemesterExportModal}
                  onNotify={setBannerMessage}
                />
              )}

              {isSemesterModalOpen && (
                <SemesterBroadsheetModal
                  courses={courses}
                  semesterOfferingId={semesterOfferingId}
                  semesterData={semesterData}
                  isLoading={isLoadingSemesterData}
                  onSelectOffering={loadSemesterReport}
                  onClose={() => setIsSemesterModalOpen(false)}
                  onNotify={setBannerMessage}
                />
              )}
            </>
          )}

          {activeTab === 'settings' && (
            <LecturerSettingsTab
              userEmail={userEmail}
              draftProfile={draftProfile}
              setDraftProfile={setDraftProfile}
              draftPreferences={draftPreferences}
              setDraftPreferences={setDraftPreferences}
              isSaving={isSaving}
              saveSuccess={saveSuccess}
              saveError={saveError}
              onSave={handleSavePreferences}
              onEmailUpdated={setUserEmail}
            />
          )}
        </div>
      </main>

      {activeSession && (
        <SessionModal
          activeSession={activeSession}
          isConfiguringSession={isConfiguringSession}
          isMinimized={isMinimized}
          setIsMinimized={setIsMinimized}
          sessionConfig={sessionConfig}
          setSessionConfig={setSessionConfig}
          gpsWarning={gpsWarning}
          isLocating={isLocating}
          isStartingSession={isStartingSession}
          qrToken={qrToken}
          countdown={countdown}
          livePresentCount={livePresentCount}
          liveEnrolledCount={liveEnrolledCount}
          manualStudentId={manualStudentId}
          setManualStudentId={setManualStudentId}
          manualAttendanceReason={manualAttendanceReason}
          setManualAttendanceReason={setManualAttendanceReason}
          manualAttendanceMessage={manualAttendanceMessage}
          isRecordingManualAttendance={isRecordingManualAttendance}
          onGetLocation={getLocation}
          onLaunchQrCode={launchQrCode}
          onCancelConfig={() => { setActiveSession(null); setIsConfiguringSession(false); }}
          onEndSession={endSession}
          onRecordManualAttendance={recordManualAttendance}
        />
      )}
    </div>
  );
}
