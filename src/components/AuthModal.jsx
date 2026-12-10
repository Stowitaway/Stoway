import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { Modal } from "../design-system/components/overlays/Modal";
import { Field, Input } from "../design-system/components/forms/Input";
import { Select } from "../design-system/components/forms/Select";
import { Button } from "../design-system/components/core/Button";
import { interpolateLinks } from "../lib/legal";

// More than 8 characters, at least one digit and one special (non-alphanumeric) character.
export const PASSWORD_RULE = /^(?=.*[0-9])(?=.*[^A-Za-z0-9]).{9,}$/;

// Sign-up question used to measure which channel brings people in.
const HEARD_ABOUT_OPTIONS = ["flyer", "whatsapp", "friend", "neighbourhood_platform", "other"];

export default function AuthModal({ onClose, onAuthenticated }) {
  const { t } = useLanguage();
  const { signUp, signIn, requestPasswordReset } = useAuth();
  const [mode, setMode] = useState("signIn");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordInvalid, setPasswordInvalid] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [heardAbout, setHeardAbout] = useState("");
  const [heardAboutOther, setHeardAboutOther] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handlePasswordChange = (e) => {
    const value = e.target.value;
    setPassword(value);
    // Once a bad password has been flagged, keep checking live so the red
    // outline clears as soon as it's fixed, rather than waiting for another submit.
    if (passwordInvalid) setPasswordInvalid(mode === "signUp" && !PASSWORD_RULE.test(value));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (mode === "reset") {
      setSubmitting(true);
      const { error: resetError } = await requestPasswordReset(email);
      setSubmitting(false);
      if (resetError) {
        setError(resetError.message);
        return;
      }
      setResetSent(true);
      return;
    }

    if (mode === "signUp" && !acceptTerms) return;
    if (mode === "signUp" && !heardAbout) {
      setError(t("auth.heardAboutRequired"));
      return;
    }

    if (mode === "signUp" && !PASSWORD_RULE.test(password)) {
      setPasswordInvalid(true);
      return;
    }
    setPasswordInvalid(false);

    setSubmitting(true);

    if (mode === "signUp") {
      const { error: signUpError } = await signUp(email, password, fullName, {
        heard_about: heardAbout,
        ...(heardAbout === "other" && heardAboutOther.trim() ? { heard_about_other: heardAboutOther.trim() } : {}),
      });
      setSubmitting(false);
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      onAuthenticated?.();
      return;
    }

    const { error: signInError } = await signIn(email, password);
    setSubmitting(false);
    if (signInError) {
      setError(signInError.message);
      return;
    }
    onAuthenticated?.();
  };

  return (
    <Modal
      title={mode === "signIn" ? t("auth.logIn") : mode === "signUp" ? t("auth.signUp") : t("auth.resetTitle")}
      onClose={onClose}
    >
      {mode === "reset" ? (
        resetSent ? (
          <div className="flex flex-col gap-4">
            <p className="m-0" style={{ fontSize: "var(--text-md)", color: "var(--text-body)" }}>
              {t("auth.resetSent", { email })}
            </p>
            <Button type="button" variant="primary" block onClick={() => { setMode("signIn"); setResetSent(false); }}>
              {t("auth.backToLogIn")}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
              {t("auth.resetIntro")}
            </p>
            <Field label={t("auth.email")}>
              <Input required autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {error && <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>{error}</p>}
            <Button type="submit" variant="primary" disabled={submitting} block>
              {t("auth.resetSend")}
            </Button>
            <Button type="button" variant="link" onClick={() => { setMode("signIn"); setError(""); }}>
              {t("auth.backToLogIn")}
            </Button>
          </form>
        )
      ) : (
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {mode === "signUp" && (
          <Field label={t("auth.fullName")}>
            <Input
              required
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </Field>
        )}

        <Field label={t("auth.email")}>
          <Input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>

        <Field
          label={t("auth.password")}
          hint={mode === "signUp" && !passwordInvalid ? t("auth.passwordHint") : undefined}
          error={passwordInvalid ? t("auth.passwordWeak") : undefined}
        >
          <Input
            required
            type="password"
            minLength={mode === "signUp" ? 9 : 6}
            value={password}
            onChange={handlePasswordChange}
            invalid={passwordInvalid}
          />
        </Field>

        {mode === "signIn" && (
          <button
            type="button"
            onClick={() => { setMode("reset"); setError(""); }}
            className="self-end"
            style={{ background: "none", border: "none", padding: 0, marginTop: "calc(-1 * var(--space-2))", cursor: "pointer", color: "var(--text-muted)", fontSize: "var(--text-sm)", textDecoration: "underline" }}
          >
            {t("auth.forgotPassword")}
          </button>
        )}

        {mode === "signUp" && (
          <Field label={t("auth.heardAbout")}>
            <Select required value={heardAbout} onChange={(e) => setHeardAbout(e.target.value)}>
              <option value="" disabled>{t("auth.heardAboutPick")}</option>
              {HEARD_ABOUT_OPTIONS.map((value) => (
                <option key={value} value={value}>{t(`auth.heardAboutOptions.${value}`)}</option>
              ))}
            </Select>
          </Field>
        )}
        {mode === "signUp" && heardAbout === "other" && (
          <Field label={t("auth.heardAboutOtherLabel")}>
            <Input type="text" maxLength={120} value={heardAboutOther} onChange={(e) => setHeardAboutOther(e.target.value)} />
          </Field>
        )}

        {mode === "signUp" && (
          <label className="flex items-start gap-2" style={{ fontSize: "var(--text-sm)" }}>
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-1"
            />
            <span>
              {interpolateLinks(t("auth.acceptTerms"), {
                terms: { label: t("legalTabTerms"), href: "/legal#terms" },
                privacy: { label: t("legalTabPrivacy"), href: "/legal#privacy" },
              })}
            </span>
          </label>
        )}

        {error && <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>{error}</p>}

        <Button type="submit" variant="primary" disabled={submitting || (mode === "signUp" && !acceptTerms)} block>
          {mode === "signIn" ? t("auth.logIn") : t("auth.signUp")}
        </Button>

        <Button
          type="button"
          variant="link"
          onClick={() => {
            setMode((m) => (m === "signIn" ? "signUp" : "signIn"));
            setError("");
            setPasswordInvalid(false);
          }}
        >
          {mode === "signIn" ? t("auth.needAccount") : t("auth.haveAccount")}
        </Button>
      </form>
      )}
    </Modal>
  );
}
