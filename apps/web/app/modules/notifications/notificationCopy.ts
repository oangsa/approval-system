import type { Notification } from "@workflow/contracts";
import type { Locale } from "~/modules/preferences/languagePreference";

const thai: Record<string, string> = {
    "results": "รายการ", "Page": "หน้า", "of": "จาก", "Showing": "แสดง",
    "Notifications": "การแจ้งเตือน",
    "Review assignment updates, request outcomes, and escalation alerts.": "ดูงานที่ได้รับมอบหมาย ผลคำขอ และการแจ้งเตือนงานเกินกำหนด",
    "Refresh": "รีเฟรช", "Marking…": "กำลังบันทึก…", "Mark all as read": "อ่านทั้งหมดแล้ว",
    "Notification filter": "ตัวกรองการแจ้งเตือน", "All": "ทั้งหมด", "Unread": "ยังไม่อ่าน", "Read": "อ่านแล้ว",
    "You have no unread notifications.": "ไม่มีการแจ้งเตือนที่ยังไม่อ่าน", "You have no notifications yet.": "ยังไม่มีการแจ้งเตือน",
    "Notifications pagination": "หน้ารายการแจ้งเตือน", "Previous": "ก่อนหน้า", "Next": "ถัดไป",
    "All caught up": "อ่านครบแล้ว", "Loading notifications…": "กำลังโหลดการแจ้งเตือน…", "Retry": "ลองอีกครั้ง",
    "No unread notifications.": "ไม่มีการแจ้งเตือนที่ยังไม่อ่าน", "View all notifications": "ดูการแจ้งเตือนทั้งหมด",
    "Refreshing notifications…": "กำลังรีเฟรชการแจ้งเตือน…", "Mark read": "ทำเครื่องหมายว่าอ่านแล้ว",
    "Open escalations": "ดูงานที่ส่งต่อ", "Open review task": "ดูงานตรวจสอบ", "Open request": "ดูคำขอ", "View request": "ดูคำขอ",
    "Your session has expired. Sign in again to continue.": "เซสชันหมดอายุแล้ว กรุณาเข้าสู่ระบบอีกครั้ง",
    "You do not have access to this content.": "คุณไม่มีสิทธิ์เข้าถึงข้อมูลนี้",
    "This request is unavailable.": "ไม่สามารถดูรายการนี้ได้",
    "The service is temporarily unavailable. Try again.": "บริการไม่พร้อมใช้งานชั่วคราว กรุณาลองอีกครั้ง",
    "Could not load notifications.": "โหลดการแจ้งเตือนไม่สำเร็จ", "Could not update notification.": "อัปเดตการแจ้งเตือนไม่สำเร็จ",
    "Could not mark notifications as read.": "ทำเครื่องหมายว่าอ่านแล้วไม่สำเร็จ",
};

export function notificationCopy(text: string, locale: Locale): string
{
    return locale === "th" ? thai[text] ?? text : text;
}


/** Translate only exact canonical title/message pairs; historical custom content stays intact. */
export function formatNotificationContent(notification: Notification, locale: Locale): { title: string; message: string }
{
    const { title, message, kind } = notification;
    if (locale === "en") return { title, message };
    const patterns: Partial<Record<Notification["kind"], { title: RegExp; message: RegExp; render(label: string, stage: string): { title: string; message: string } }>> = {
        TASK_ASSIGNED: { title: /^Approval task assigned \((.+)\)$/, message: /^Request (.+) requires your Stage (\d+) approval review\.$/, render: (label, stage) => ({ title: `ได้รับมอบหมายงานอนุมัติ (${label})`, message: `คำขอ ${label} รอให้คุณตรวจสอบอนุมัติขั้นที่ ${stage}` }) },
        TASK_REASSIGNED: { title: /^Approval task reassigned \((.+)\)$/, message: /^Stage (\d+) approval task for (.+) has been reassigned to you\.$/, render: (label, stage) => ({ title: `มอบหมายงานอนุมัติใหม่ (${label})`, message: `งานอนุมัติขั้นที่ ${stage} สำหรับ ${label} มอบหมายให้คุณแล้ว` }) },
        REQUEST_APPROVED: { title: /^Request approved \((.+)\)$/, message: /^Your request (.+) has been approved\.$/, render: (label) => ({ title: `คำขอได้รับอนุมัติ (${label})`, message: `คำขอ ${label} ของคุณได้รับอนุมัติแล้ว` }) },
        REQUEST_REJECTED: { title: /^Request rejected \((.+)\)$/, message: /^Your request (.+) has been rejected\.$/, render: (label) => ({ title: `คำขอถูกปฏิเสธ (${label})`, message: `คำขอ ${label} ของคุณถูกปฏิเสธแล้ว` }) },
        REQUEST_RETURNED: { title: /^Request returned \((.+)\)$/, message: /^Your request (.+) was returned for revision\.$/, render: (label) => ({ title: `ส่งคำขอกลับเพื่อแก้ไข (${label})`, message: `คำขอ ${label} ของคุณส่งกลับมาเพื่อแก้ไขแล้ว` }) },
        REQUEST_WITHDRAWN: { title: /^Request withdrawn \((.+)\)$/, message: /^Request (.+) was withdrawn by the requester and no longer requires review\.$/, render: (label) => ({ title: `ถอนคำขอแล้ว (${label})`, message: `ผู้ขอถอนคำขอ ${label} แล้ว จึงไม่ต้องตรวจสอบต่อ` }) },
        TASK_OVERDUE_REMINDER: { title: /^Approval task overdue: (.+)$/, message: /^Stage (\d+) approval task for (.+) is past its SLA deadline\.$/, render: (label, stage) => ({ title: `งานอนุมัติเกินกำหนด: ${label}`, message: `งานอนุมัติขั้นที่ ${stage} สำหรับ ${label} เกินกำหนด SLA แล้ว` }) },
        TASK_ESCALATED: { title: /^SLA escalation: (.+)$/, message: /^Stage (\d+) approval task for (.+) is overdue and requires administrator attention\.$/, render: (label, stage) => ({ title: `ส่งต่องานเกินกำหนด SLA: ${label}`, message: `งานอนุมัติขั้นที่ ${stage} สำหรับ ${label} เกินกำหนดและต้องให้ผู้ดูแลตรวจสอบ` }) },
    };
    const pattern = patterns[kind];
    const titleMatch = pattern?.title.exec(title);
    const messageMatch = pattern?.message.exec(message);
    if (!pattern || !titleMatch || !messageMatch) return { title, message };
    const stageFirst = kind === "TASK_REASSIGNED" || kind === "TASK_OVERDUE_REMINDER" || kind === "TASK_ESCALATED";
    const label = messageMatch[stageFirst ? 2 : 1];
    const stage = messageMatch[stageFirst ? 1 : 2] ?? "";
    return label !== undefined && label === titleMatch[1] ? pattern.render(label, stage) : { title, message };
}
