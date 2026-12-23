
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { ShieldCheck, Loader2 } from "lucide-react";

export default function VerifyMFA() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [factorId, setFactorId] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function prepareMFA() {
      try {
        // 1. Check authenticated user
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          navigate("/system-gateway-20/login", { replace: true });
          return;
        }

        // 2. Confirm admin permission
        const { data: admin, error: adminError } = await supabase
          .from("admin_users")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (adminError) throw adminError;

        if (!admin) {
          await supabase.auth.signOut();
          navigate("/system-gateway-20/login", { replace: true });
          return;
        }

        // 3. Find a verified TOTP factor
        const { data: factors, error: factorsError } =
          await supabase.auth.mfa.listFactors();

        if (factorsError) throw factorsError;

        const verifiedFactor = factors.totp?.find(
          (factor) => factor.status === "verified"
        );

        if (!verifiedFactor) {
          navigate("/admin/setup-mfa", { replace: true });
          return;
        }

        // 4. Create a challenge
        const { data: challenge, error: challengeError } =
          await supabase.auth.mfa.challenge({
            factorId: verifiedFactor.id,
          });

        if (challengeError) throw challengeError;

        if (cancelled) return;

        setFactorId(verifiedFactor.id);
        setChallengeId(challenge.id);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Could not prepare MFA verification.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    prepareMFA();

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  async function handleVerify(event) {
    event.preventDefault();
    setError("");

    if (!factorId || !challengeId || code.length !== 6) {
      setError("Enter the six-digit code from Google Authenticator.");
      return;
    }

    setVerifying(true);

    try {
      // 5. Verify the authenticator code
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId,
        code,
      });

      if (verifyError) throw verifyError;

      // 6. Confirm that the session has reached AAL2
      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

      if (assuranceError) throw assuranceError;

      if (assurance.currentLevel !== "aal2") {
        throw new Error("MFA verification failed. AAL2 was not reached.");
      }

      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err.message || "Invalid code. Please try again.");
      setCode("");
    } finally {
      setVerifying(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950">
        <Loader2 className="animate-spin text-emerald-500" size={32} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <div className="mb-6 flex justify-center">
          <div className="rounded-full bg-emerald-500/10 p-4">
            <ShieldCheck className="text-emerald-400" size={36} />
          </div>
        </div>

        <h1 className="text-center text-2xl font-bold text-white">
          Two-factor authentication
        </h1>

        <p className="mt-3 text-center text-sm text-slate-400">
          Open Google Authenticator and enter the six-digit code for your
          administrator account.
        </p>

        {error && (
          <div className="mt-5 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
            {error}
          </div>
        )}

        <form onSubmit={handleVerify} className="mt-7">
          <label className="mb-2 block text-sm text-slate-300">
            Authentication code
          </label>

          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            pattern="[0-9]{6}"
            required
            value={code}
            onChange={(e) =>
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
            }
            placeholder="Enter 6-digit code"
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-4 py-3 text-center text-xl tracking-[0.4em] text-white outline-none focus:border-emerald-500"
          />

          <button
            type="submit"
            disabled={verifying || code.length !== 6 || !challengeId}
            className="mt-5 w-full rounded-lg bg-emerald-600 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {verifying ? "Verifying..." : "Verify and Continue"}
          </button>
        </form>

        <button
          type="button"
          onClick={async () => {
            await supabase.auth.signOut();
            navigate("/system-gateway-20/login", { replace: true });
          }}
          className="mt-5 w-full text-sm text-slate-400 hover:text-white"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
