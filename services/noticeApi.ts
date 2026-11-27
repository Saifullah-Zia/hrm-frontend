import apiClient from "@/lib/apiClient";

export type NoticeResponseStatus = "PENDING" | "ACKNOWLEDGED" | "REPLIED";

export interface NoticeDto {
  id?: number;
  userId: number;
  employeeName?: string;
  noticeType: "TERMINATION" | "WARNING";
  title: string;
  description: string;
  effectiveDate?: string;
  attachmentUrl?: string;
  createdAt?: string;
  createdBy?: number;
  createdByName?: string;
  /** Optional last day for the employee's reply (yyyy-MM-dd). */
  replyDeadline?: string | null;
  // Filled by the server:
  acknowledgedAt?: string | null;
  reply?: string | null;
  repliedAt?: string | null;
  responseStatus?: NoticeResponseStatus;
  replyOverdue?: boolean;
}

/** Window event asking an open notices page to show a notice (detail: notice id). */
export const OPEN_NOTICE_EVENT = "hrm:open-notice";

/** Maximum length of an employee's reply (matches the backend). */
export const MAX_NOTICE_REPLY = 4000;

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

export const noticeApi = {
  sendNotice: async (dto: NoticeDto): Promise<NoticeDto> => {
    const response = await apiClient.post<NoticeDto>(`${BASE_URL}/api/notices/send`, dto);
    return response.data;
  },

  getAllNotices: async (): Promise<NoticeDto[]> => {
    const response = await apiClient.get<NoticeDto[]>(`${BASE_URL}/api/notices/all`);
    return response.data;
  },

  getNoticesByUserId: async (userId: number): Promise<NoticeDto[]> => {
    const response = await apiClient.get<NoticeDto[]>(`${BASE_URL}/api/notices/user/${userId}`);
    return response.data;
  },

  /** The employee confirms they have read the notice. */
  acknowledge: async (id: number): Promise<NoticeDto> => {
    const response = await apiClient.post<NoticeDto>(`${BASE_URL}/api/notices/${id}/acknowledge`);
    return response.data;
  },

  /** The employee's written reply. It is final. */
  reply: async (id: number, reply: string): Promise<NoticeDto> => {
    const response = await apiClient.post<NoticeDto>(`${BASE_URL}/api/notices/${id}/reply`, { reply });
    return response.data;
  },
};
