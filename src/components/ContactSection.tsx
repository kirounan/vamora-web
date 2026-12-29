import { useEffect, useRef, useState } from "react";
import { SUPPORT_EMAIL } from "../config";
import { useLocale } from "../lib/locale";
import Icon from "./Icon";

export default function ContactSection() {
  const { t } = useLocale();
  const address = useRef<HTMLAnchorElement>(null);
  const [feedback, setFeedback] = useState<"copied" | "manual" | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const copyLabel = t("Copy email address", "نسخ البريد الإلكتروني");

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copyEmail() {
    try {
      await window.navigator.clipboard.writeText(SUPPORT_EMAIL);
      setFeedback("copied");
    } catch {
      if (address.current) {
        window.getSelection()?.selectAllChildren(address.current);
      }
      setFeedback("manual");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFeedback(null), 3000);
  }

  return (
    <section className="support" id="support" aria-labelledby="support-title">
      <div className="container support-inner">
        <h2 id="support-title">
          {t("Contact us", "تواصل معنا")}
          <em>.</em>
        </h2>
        <p>
          {t(
            "Planning a tournament or need help with the app? Email our team.",
            "بتنظّم بطولة أو محتاج مساعدة في التطبيق؟ ابعت لنا على الإيميل.",
          )}
        </p>
        <svg
          className="support-play"
          viewBox="0 0 210 90"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m18 19 12 12m0-12L18 31m94 18 12 12m0-12-12 12" />
          <circle cx="12" cy="69" r="8" stroke="var(--lime)" />
          <path d="M30 69C91 71 97 -17 189 32" strokeDasharray="6 8" />
          <path d="m184 16 12 20-23 4" stroke="var(--lime)" />
        </svg>
        <div className="support-actions">
          <a ref={address} href={"mailto:" + SUPPORT_EMAIL} dir="ltr">
            {SUPPORT_EMAIL}
          </a>
          <button
            type="button"
            onClick={copyEmail}
            title={copyLabel}
            aria-label={copyLabel}
          >
            <Icon name={feedback === "copied" ? "check" : "copy"} size={21} />
          </button>
          <span role="status">
            {feedback === "copied" &&
              t("Email copied", "تم نسخ البريد الإلكتروني")}
            {feedback === "manual" &&
              t("Copy the address manually", "انسخ البريد الإلكتروني يدويًا")}
          </span>
        </div>
      </div>
    </section>
  );
}
