
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { ShieldCheck, Loader2 } from "lucide-react";

export default function MFASetup() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [qrCode, setQrCode] = useState("");
  const [factorId, setFactorId] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Confirm that the signed-in user is an authorized admin.
  useEffect(() => {
    async function checkAdmin() {
      try {
        const { data: { user }, error: userError } =
          await supabase.auth.getUser();

        if (userError || !user) {
          navigate("/system-gateway-20/login", { replace: true });
          return;
        }

        const { data: admin, error: adminError } = await supabase
          .from("admin_users")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (adminError || !admin) {
          await supabase.auth.signOut();
          navigate("/system-gateway-20/login", { replace: true });
          return;
        }

        // If a verified TOTP factor already exists, setup is unnecessary.
        const { data: factors, error: factorsError } =
          await supabase.auth.mfa.listFactors();

        if (factorsError) throw factorsError;

        const verifiedFactor = factors.totp?.find(
          (factor) => factor.status === "verified"
        );

        if (verifiedFactor) {
          navigate("/admin/verify-mfa", { replace: true });
          return;
        }
      } catch (err) {
        setError(err.message || "Failed to check admin account.");
      } finally {
        setLoading(false);
      }
    }

    checkAdmin();
  }, [navigate]);

  // Generate the QR code for Google Authenticator.
  async function startEnrollment() {
    setError("");
    setSuccess("");
    setEnrolling(true);

    try {
      const { data, error: enrollError } =
        await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: "Impano Janvier Portfolio Admin",
        });

      if (enrollError) throw enrollError;

      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
    } catch (err) {
      setError(err.message || "Could not generate the QR code.");
    } finally {
      setEnrolling(false);
    }
  }

  // Create an MFA challenge and verify the authenticator code.
  async function verifyEnrollment(event) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!factorId || !code.trim()) {
      setError("Please enter your authenticator code.");
      return;
    }

    setVerifying(true);

    try {
      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({
          factorId,
        });

      if (challengeError) throw challengeError;

      setChallengeId(challenge.id);

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code: code.trim(),
      });

      if (verifyError) throw verifyError;

      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

      if (assuranceError) throw assuranceError;

      if (assurance.currentLevel !== "aal2") {
        throw new Error("MFA verification did not reach AAL2.");
      }

      setSuccess("Google Authenticator connected successfully!");

      setTimeout(() => {
        navigate("/admin", { replace: true });
      }, 1200);
    } catch (err) {
      setError(err.message || "Verification failed. Try again.");
    } finally {
      setVerifying(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin" size={32} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <div className="mb-6 flex justify-center">
          <div className="rounded-full bg-emerald-500/10 p-4">
            <ShieldCheck className="text-emerald-400" size={36} />
          </div>
        </div>

        <h1 className="text-center text-2xl font-bold text-white">
          Set up two-factor authentication
        </h1>

        <p className="mt-3 text-center text-sm text-slate-400">
          Connect Google Authenticator to secure your administrator account.
        </p>

        {error && (
          <div className="mt-5 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {success && (
          <div className="mt-5 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-400">
            {success}
          </div>
        )}

        {!qrCode && (
          <button
            onClick={startEnrollment}
            disabled={enrolling}
            className="mt-7 w-full rounded-lg bg-emerald-600 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {enrolling ? "Generating QR code..." : "Generate QR Code"}
          </button>
        )}

        {qrCode && (
          <>
            <div className="mt-7 rounded-xl bg-white p-4">
              <img
                src={qrCode}
                alt="Google Authenticator enrollment QR code"
                className="mx-auto h-52 w-52"
              />
            </div>

            <p className="mt-5 text-center text-sm text-slate-300">
              1. Open Google Authenticator on your phone.
              <br />
              2. Scan the QR code above.
              <br />
              3. Enter the six-digit code shown in the app.
            </p>

            <form onSubmit={verifyEnrollment} className="mt-6">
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
                disabled={verifying || code.length !== 6}
                className="mt-4 w-full rounded-lg bg-emerald-600 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {verifying ? "Verifying..." : "Verify and Enable MFA"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
