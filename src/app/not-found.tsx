import Link from "next/link";
import { Compass, Home } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="pact-surface rounded-3xl p-8 max-w-md w-full text-center space-y-5">
        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
          style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
        >
          <Compass className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <div className="font-display text-3xl font-extrabold" style={{ color: "var(--accent)" }}>
            404
          </div>
          <h1 className="font-display text-lg font-bold">Страница не найдена</h1>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Возможно, комната уже закрыта или ссылка введена с опечаткой. Вернитесь на главную и введите 4-буквенный код.
          </p>
        </div>
        <Link
          href="/"
          className="pact-btn-primary w-full py-3.5 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2"
        >
          <Home className="w-4 h-4" />
          <span>Вернуться на главную</span>
        </Link>
      </div>
    </div>
  );
}
