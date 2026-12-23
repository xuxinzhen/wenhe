import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Phone,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  ApiError,
  fetchHealth,
  loginWithPhone,
  type AuthInfo,
  type ServerHealth,
} from '../api/server';

interface LoginViewProps {
  onLogin: (auth: AuthInfo) => void;
}

/**
 * Phone-number identity gate.
 * No SMS code, no password — the phone number is only used as the unique user
 * id so that every family member's records stay separate on the home server.
 */
export function LoginView({ onLogin }: LoginViewProps) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [healthError, setHealthError] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchHealth()
      .then((h) => {
        if (alive) setHealth(h);
      })
      .catch(() => {
        if (alive) setHealthError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const digits = phone.replace(/\D/g, '');
  const valid = digits.length >= 6 && digits.length <= 15;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const auth = await loginWithPhone(digits);
      onLogin(auth);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '登录失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#0B0D10] text-[#F4F6F8] flex flex-col items-center justify-center px-5 py-10 relative overflow-hidden">
      {/* ambient glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full bg-[#C8F53B]/10 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-[360px] h-[360px] rounded-full bg-sky-500/10 blur-[110px]" />

      <div className="w-full max-w-sm relative z-10 space-y-7">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-[#C8F53B]/15 border border-[#C8F53B]/40 flex items-center justify-center">
            <Sparkles className="w-8 h-8 text-[#C8F53B]" />
          </div>
          <h1 className="font-timer text-4xl font-bold tracking-wide">
            稳核 <span className="text-[#C8F53B]">PLANK</span>
          </h1>
          <p className="text-sm text-[#9AA5B4]">
            居家三件套 · 视频陪练 · 本机服务
          </p>
        </div>

        <div className="rounded-3xl bg-[#14181F] border border-white/10 p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-phone"
              className="text-xs font-semibold text-[#D3DCE6] flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5 text-[#C8F53B]" />
              手机号登录
            </label>
            <input
              id="login-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={15}
              placeholder="输入手机号，仅作为你的唯一 ID"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submit();
              }}
              className="w-full min-h-[52px] rounded-2xl bg-[#0D1015] border border-white/12 focus:border-[#C8F53B]/70 outline-none px-4 text-base font-timer tracking-wider text-[#F4F6F8] placeholder:text-[#5F6B7A] placeholder:font-sans placeholder:tracking-normal placeholder:text-sm"
            />
            <p className="text-[11px] text-[#7C8797] leading-relaxed flex items-start gap-1.5 pt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-[1px]" />
              <span>
                无需验证码与密码。手机号只用于区分用户，你的训练数据保存在家里这台电脑上。
              </span>
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-500/12 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={!valid || busy}
            onClick={() => void submit()}
            className="w-full min-h-[54px] rounded-2xl bg-[#C8F53B] hover:bg-[#d5ff4d] active:scale-[0.98] disabled:opacity-35 disabled:active:scale-100 text-[#0B0D10] text-base font-bold flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#C8F53B]/15"
          >
            {busy ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>正在进入…</span>
              </>
            ) : (
              <>
                <span>进入训练</span>
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>
        </div>

        <div className="rounded-2xl bg-[#0E1116] border border-white/8 px-4 py-3 flex items-center gap-3 text-xs">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              health
                ? 'bg-emerald-500/15 text-emerald-300'
                : healthError
                ? 'bg-rose-500/15 text-rose-300'
                : 'bg-white/[0.06] text-[#8E98A8]'
            }`}
          >
            {health ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : healthError ? (
              <Server className="w-4 h-4" />
            ) : (
              <Loader2 className="w-4 h-4 animate-spin" />
            )}
          </div>
          <div className="min-w-0">
            {health ? (
              <>
                <p className="text-[#D3DCE6] font-medium truncate">
                  本机服务在线 · v{health.version}
                </p>
                <p className="text-[#7C8797] truncate mt-0.5">
                  {health.model.split(' (')[0]} · 已注册 {health.stats.users} 位用户
                </p>
                {health.tailscale && (
                  <p
                    className={`truncate mt-0.5 ${
                      health.tailscale.available ? 'text-emerald-300/90' : 'text-amber-300/90'
                    }`}
                  >
                    {health.tailscale.available
                      ? `Tailscale 已连接 · ${health.tailscale.ip}`
                      : 'Tailscale 未连接（仅同一局域网可访问）'}
                  </p>
                )}
              </>
            ) : healthError ? (
              <>
                <p className="text-rose-200 font-medium">无法连接本机服务</p>
                <p className="text-[#7C8797] mt-0.5">
                  请确认电脑已运行 `python -m server`，手机已打开 Tailscale
                </p>
              </>
            ) : (
              <p className="text-[#8E98A8]">正在连接本机服务…</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
