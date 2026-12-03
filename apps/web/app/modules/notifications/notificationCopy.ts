import { preferredBrowserLocale } from "~/modules/requests/requestPresentation";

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

export function notificationCopy(text: string): string
{
    return preferredBrowserLocale() === "th" ? thai[text] ?? text : text;
}
