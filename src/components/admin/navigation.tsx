"use client";
import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
  SheetDescription,
} from "@/components/ui/sheet";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  LayoutDashboard,
  Camera,
  Grid2X2,
  Tags,
  ClipboardList,
  MessageSquare,
  Image,
  Users,
  Settings,
} from "lucide-react";
const shortcuts = [
  { href: "/admin", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/admin/rentals", label: "Đơn thuê", icon: ClipboardList },
  { href: "/admin/cameras", label: "Máy ảnh", icon: Camera },
];
const more = [
  {
    href: "/admin/rental-policies",
    label: "Quy định thuê máy",
    icon: ClipboardList,
  },
  { href: "/admin/categories", label: "Danh mục", icon: Grid2X2 },
  { href: "/admin/prices", label: "Giá thuê", icon: Tags },
  { href: "/admin/feedbacks", label: "Feedback", icon: MessageSquare },
  { href: "/admin/banners", label: "Banner", icon: Image },
  { href: "/admin/users", label: "Người dùng", icon: Users },
  { href: "/admin/settings", label: "Cài đặt", icon: Settings },
];
export function AdminNavigation({ mobile = false }: { mobile?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const current = path === "/admin/images" ? "/admin/cameras" : path;
  function renderLink({ href, label, icon: Icon }: (typeof shortcuts)[number]) {
    return (
      <Link
        href={href}
        key={href}
        aria-current={current === href ? "page" : undefined}
        onClick={() => setOpen(false)}
      >
        <Icon size={20} aria-hidden />
        {label}
      </Link>
    );
  }
  if (!mobile)
    return (
      <nav aria-label="Quản trị">{[...shortcuts, ...more].map(renderLink)}</nav>
    );

  return (
    <nav className="admin-mobile-nav" aria-label="Điều hướng quản trị">
      {shortcuts.map(renderLink)}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          className={
            more.some((link) => link.href === current) ? "is-active" : undefined
          }
        >
          <Menu size={20} aria-hidden />
          Menu
        </SheetTrigger>
        <SheetContent className="admin-menu">
          <SheetTitle className="text-xl font-semibold">Quản trị</SheetTitle>
          <SheetDescription className="sr-only">
            Các mục quản lý khác
          </SheetDescription>
          <nav aria-label="Các mục khác">{more.map(renderLink)}</nav>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
