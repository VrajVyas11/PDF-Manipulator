"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import Brand from "./Brand";
import { usePathname } from "next/navigation";
import { Github, Linkedin, Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "../ui/sheet";
import { navLinks } from "../../app/Constants/index.ts";
import { cn } from "@/lib/utils";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-p1";

const Notch = ({ className }) => (
  <svg width="8" height="22" viewBox="0 0 8 22" aria-hidden className={cn("absolute", className)}>
    <path fillRule="evenodd" clipRule="evenodd" d="M2.5 0H0.5V4V18V22H2.5V16.25L7.63991 11.7526C8.09524 11.3542 8.09524 10.6458 7.63991 10.2474L2.5 5.75V0Z" fill="#2EF2FF" />
  </svg>
);

const MobileNav = () => {
  const location = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [location]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 flex h-14 items-center justify-between border-b border-white/10 bg-black/90 pl-5 pr-3 backdrop-blur-md sm:pl-8 sm:pr-6 lg:hidden">
      <Link href="/" className={cn("flex min-h-11 items-center gap-2 rounded-lg", FOCUS)}>
        <Brand size={32} />
      </Link>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger aria-label="Open menu" className={cn("flex size-11 items-center justify-center rounded-xl text-white transition-colors active:bg-white/10", FOCUS)}>
          <Menu size={22} strokeWidth={2} aria-hidden />
        </SheetTrigger>
        <SheetContent
          aria-describedby={undefined}
          className="flex w-full flex-col gap-0 overflow-y-auto border-white/10 bg-black p-0 font-text text-white sm:w-80 [&>button]:right-3 [&>button]:top-1.5 [&>button]:size-11 [&>button]:rounded-xl [&>button]:bg-transparent [&>button]:opacity-100 [&>button_svg]:size-[22px]"
        >
          <SheetTitle className="flex h-14 shrink-0 items-center gap-2 border-b border-white/10 pl-5 text-base font-normal sm:pl-6">
            <Brand size={32} />
          </SheetTitle>
          <nav aria-label="Tools" className="flex-1 px-3 py-4">
            <ul className="flex flex-col gap-0.5">
              {navLinks.slice(0, 9).map((link) => {
                const active = link.URL === location;
                return (
                  <li key={link.id}>
                    <Link
                      href={link.URL}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn("relative flex min-h-[52px] items-center gap-4 overflow-hidden rounded-full px-5 text-[15px] font-medium transition-colors", active ? "g4 text-white" : "text-p5 active:bg-white/10", FOCUS)}
                    >
                      {active && <Notch className="-left-px" />}
                      {active && <Notch className="-right-px rotate-180" />}
                      <Image src={link.icon} alt="" width={24} height={24} className={cn("size-6 object-contain", active && "brightness-200")} />
                      {link.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="flex gap-6 border-t border-white/10 px-8 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {navLinks.slice(9).map((link) => {
              const Icon = link.name === "LinkedIn" ? Linkedin : Github;
              return (
                <a key={link.id} href={link.URL} target="_blank" rel="noopener noreferrer" className={cn("flex min-h-11 items-center gap-2 rounded-lg text-sm text-p5", FOCUS)}>
                  <Icon size={18} aria-hidden />
                  {link.name}
                </a>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
};

export default MobileNav;
