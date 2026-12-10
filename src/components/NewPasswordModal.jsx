import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { Modal } from "../design-system/components/overlays/Modal";
import { Field, Input } from "../design-system/components/forms/Input";
import { Button } from "../design-system/components/core/Button";
import { PASSWORD_RULE } from "./AuthModal";

// Shown after someone opens the link in a "reset your password" email.
export default function NewPasswordModal() {
  const { t } = useLanguage();
  const { updatePassword, cancelPasswordRecovery } = useAuth();
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!PASSWORD_RULE.test(password)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSubmitting(true);
    const { error: updateError } = await updatePassword(password);
    setSubmitting(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDone(true);
  };

  if (done) return null;

  return (
    <Modal title={t("auth.newPasswordTitle")} onClose={cancelPasswordRecovery}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field
          label={t("auth.newPassword")}
          hint={!invalid ? t("auth.passwordHint") : undefined}
          error={invalid ? t("auth.passwordWeak") : undefined}
        >
          <Input
            required
            autoFocus
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (invalid) setInvalid(!PASSWORD_RULE.test(e.target.value));
            }}
            invalid={invalid}
          />
        </Field>
        {error && <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>{error}</p>}
        <Button type="submit" variant="primary" disabled={submitting} block>
          {t("auth.saveNewPassword")}
        </Button>
      </form>
    </Modal>
  );
}
