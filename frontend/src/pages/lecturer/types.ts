export interface LecturerProfile {
  firstName: string;
  lastName: string;
}

export interface LecturerPreferences {
  radius: number;
  qrSpeed: number;
  requireLocation: boolean;
}

export interface ActiveSessionState {
  id: string;
  code: string;
  sessionId?: string;
}

export interface SessionConfig {
  lat: number;
  lng: number;
  radius: number;
  requireLocation: boolean;
}

export interface SessionHistoryItem {
  id: string;
  course_offering_id: string;
  course_code: string;
  course_name: string;
  level: number;
  semester: number;
  start_time: string;
  end_time: string | null;
  duration_min: number | null;
  status: string;
  present: number;
  enrolled: number;
}

export interface StudentRecordItem {
  id: string;
  student_name: string;
  index_number: string;
  level: number;
  semester: number;
  course_code: string;
  course_name: string;
  course_offering_id: string | null;
  session_id: string;
  session_date: string;
  status: string;
  method: string;
  checked_in_at: string;
}

export interface SessionRosterPayload {
  session: {
    id: string;
    course_code: string;
    course_name: string;
    start_time: string;
    end_time: string | null;
    enrolled_count?: number;
  };
  records: Array<{
    id: string;
    name: string;
    index_number: string;
    method: string;
    status: string;
    checked_in_at: string;
  }>;
}
