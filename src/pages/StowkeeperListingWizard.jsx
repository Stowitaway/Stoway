import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import logo from "../assets/brand/stoway-logo-blue.png";
import { ROOM_TYPES, localizedText } from "../data/listings";
import { fuzzLocation, geocodeAddress, reverseGeocode } from "../lib/geocode";
import { useLanguage } from "../i18n/LanguageContext";
import { supabase } from "../lib/supabaseClient";
import { navigate } from "../lib/navigation";
import { Field, Input } from "../design-system/components/forms/Input";
import { Textarea } from "../design-system/components/forms/Textarea";
import { PhotoUploader } from "../design-system/components/forms/PhotoUploader";
import { Button } from "../design-system/components/core/Button";
import { Icon } from "../design-system/components/core/Icon";
import { Tag } from "../design-system/components/core/Tag";
import { PriceStamp } from "../design-system/components/core/PriceStamp";
import { TERMS_VERSION, interpolateLinks } from "../lib/legal";
import { pseudonym } from "../lib/displayName";

const ROOM_ICON = { cellar: "house-down", garage: "car-front-fill", storage: "door-closed" };

// Price suggestion from the business plan: 40 % of the €22.52/m² monthly
// self-storage benchmark, times the size. The owner may go up to 50 % either
// way from it.
const BENCHMARK_PER_M2 = 22.52;
const SUGGESTION_SHARE = 0.4;
const MAX_DEVIATION = 0.5;

function priceRange(size) {
  const m2 = Number(size);
  if (!(m2 > 0)) return null;
  const suggested = Math.max(1, Math.round(m2 * BENCHMARK_PER_M2 * SUGGESTION_SHARE));
  return {
    suggested,
    min: Math.max(1, Math.ceil(suggested * (1 - MAX_DEVIATION))),
    max: Math.floor(suggested * (1 + MAX_DEVIATION)),
  };
}

// The price that will be saved: what the owner typed, or the suggestion if
// they left the field empty.
function effectivePrice(form) {
  if (String(form.price).trim() !== "") return Number(form.price);
  return priceRange(form.size)?.suggested ?? 0;
}

function formFromListing(listing) {
  if (!listing) {
    return {
      title: "",
      city: "",
      address: "",
      neighbourhood: "",
      country: "",
      type: ROOM_TYPES[0].value,
      size: "",
      price: "",
      description: "",
      photos: [],
    };
  }
  return {
    title: localizedText(listing.title, "en"),
    city: listing.city ?? "",
    address: "",
    neighbourhood: listing.neighbourhood,
    country: listing.country ?? "",
    type: listing.type,
    size: String(listing.size ?? ""),
    price: String(listing.price ?? ""),
    description: localizedText(listing.description, "en"),
    photos: (listing.photos ?? []).map((url, i) => ({ id: `existing-${i}`, kind: "existing", url })),
  };
}

async function uploadPhotos(userId, photos) {
  const urls = [];
  for (const { file } of photos) {
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}-${file.name}`;
    const { error } = await supabase.storage.from("listing-photos").upload(path, file);
    if (error) throw error;
    const { data } = supabase.storage.from("listing-photos").getPublicUrl(path);
    urls.push(data.publicUrl);
  }
  return urls;
}

// A full-page, one-question-per-screen flow for creating or editing a
// listing, in place of the old single popup form. `listing`: pass an
// existing row to edit it, omit to create a new one.
export default function StowkeeperListingWizard({ listing, onDone }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isEdit = Boolean(listing);

  const [form, setForm] = useState(() => formFromListing(listing));
  const [hostTermsAccepted, setHostTermsAccepted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [stepError, setStepError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  // When editing, load the private exact address so the host can add or
  // correct it (listings from before addresses were stored have none).
  useEffect(() => {
    if (!isEdit) return;
    supabase
      .from("listing_addresses")
      .select("address")
      .eq("listing_id", listing.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setForm((f) => (f.address ? f : { ...f, address: data.address }));
      });
  }, [isEdit, listing?.id]);

  // The exact address lives in its own table, readable only by the host and
  // by renters whose booking the host accepted. Never on the public listing.
  const saveAddress = async (listingId, address) => {
    if (!address.trim()) return;
    const { error } = await supabase
      .from("listing_addresses")
      .upsert({ listing_id: listingId, owner_id: user.id, address: address.trim(), updated_at: new Date().toISOString() });
    if (error) throw error;
  };

  const handlePhotosAdd = (files) => {
    const newPhotos = files.map((file) => ({
      id: `new-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      kind: "new",
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setForm((f) => ({ ...f, photos: [...f.photos, ...newPhotos] }));
  };

  const removePhoto = (index) => {
    setForm((f) => {
      const item = f.photos[index];
      if (item.kind === "new") URL.revokeObjectURL(item.previewUrl);
      return { ...f, photos: f.photos.filter((_, i) => i !== index) };
    });
  };

  const handleExit = () => {
    if (window.confirm(t("wizard.exitConfirm"))) {
      onDone();
      navigate("/stowkeeper");
    }
  };

  const submit = async () => {
    setSubmitting(true);
    setStepError("");
    try {
      let lat;
      let lng;
      let neighbourhood = form.neighbourhood;
      let city = form.city;
      let country = form.country;
      if (!isEdit) {
        const geocoded = await geocodeAddress(`${form.address}, ${form.city}`);
        if (!geocoded) {
          setStepError(t("modal.addressNotFound"));
          setSubmitting(false);
          return;
        }
        const place = await reverseGeocode(geocoded.lat, geocoded.lng);
        neighbourhood = place.neighbourhood || form.city;
        city = place.city || form.city;
        country = place.country || "";
        ({ lat, lng } = fuzzLocation(geocoded));
      }

      const newFiles = form.photos.filter((p) => p.kind === "new");
      const uploadedUrls = await uploadPhotos(user.id, newFiles);
      const existingUrls = form.photos.filter((p) => p.kind === "existing").map((p) => p.url);
      const photoUrls = [...existingUrls, ...uploadedUrls];

      const payload = {
        title: form.title,
        description: form.description,
        neighbourhood,
        city,
        country,
        type: form.type,
        size: Number(form.size) || 0,
        price: effectivePrice(form),
        photos: photoUrls,
      };

      if (isEdit) {
        const { data, error } = await supabase.from("listings").update(payload).eq("id", listing.id).select().single();
        if (error) throw error;
        await saveAddress(listing.id, form.address);
        onDone(data, "updated");
      } else {
        const { data, error } = await supabase
          .from("listings")
          .insert({
            ...payload,
            owner_id: user.id,
            // Never the real name: listings are public. Names are only
            // shared between host and renter once a booking is accepted.
            host_name: pseudonym(user.id),
            lat,
            lng,
            host_terms_accepted_at: new Date().toISOString(),
            host_terms_version: TERMS_VERSION,
          })
          .select()
          .single();
        if (error) throw error;
        // The listing is already saved, so don't fail (and risk a duplicate
        // on retry) if the address can't be: the host can add it by editing.
        await saveAddress(data.id, `${form.address}, ${form.city}`).catch(() => {});
        onDone(data, "created");
      }
      navigate("/stowkeeper");
    } catch (err) {
      setStepError(err.message);
      setSubmitting(false);
    }
  };

  // --- Step definitions -----------------------------------------------
  const steps = [
    !isEdit && {
      key: "intro",
      icon: null,
      validate: () => true,
      render: () => (
        <div className="flex flex-col items-center gap-4 py-10 text-center">
          <img src={logo} alt="" width={72} height={72} />
          <h1 className="m-0" style={{ fontSize: "var(--text-3xl)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)" }}>
            {t("wizard.introTitle")}
          </h1>
          <p className="m-0" style={{ fontSize: "var(--text-md)", color: "var(--text-muted)", maxWidth: 440 }}>
            {t("wizard.introBody")}
          </p>
        </div>
      ),
    },
    {
      key: "title",
      icon: "pencil-square",
      validate: () => form.title.trim().length > 0,
      render: () => (
        <Field label={null}>
          <Input
            autoFocus
            type="text"
            value={form.title}
            onChange={update("title")}
            placeholder={t("modal.titlePlaceholder")}
            style={{ fontSize: "var(--text-xl)", padding: "var(--space-4)" }}
          />
        </Field>
      ),
    },
    {
      key: "type",
      icon: "box-seam",
      validate: () => Boolean(form.type),
      render: () => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ROOM_TYPES.map((rt) => {
            const selected = form.type === rt.value;
            return (
              <button
                key={rt.value}
                type="button"
                onClick={() => setForm((f) => ({ ...f, type: rt.value }))}
                className="flex flex-col items-center gap-3 rounded-xl p-6"
                style={{
                  border: `var(--border-width-strong) solid ${selected ? "var(--border-brand)" : "var(--border-subtle)"}`,
                  background: "var(--surface-card)",
                  cursor: "pointer",
                  transition: "var(--transition-base)",
                }}
              >
                <span
                  className={`sw-roomicon--${rt.value}`}
                  style={{ width: 72, height: 72, borderRadius: "var(--radius-pill)", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name={ROOM_ICON[rt.value]} style={{ fontSize: 32 }} />
                </span>
                <span style={{ fontSize: "var(--text-md)", fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
                  {t(`roomTypes.${rt.value}`)}
                </span>
              </button>
            );
          })}
        </div>
      ),
    },
    !isEdit && {
      key: "location",
      icon: "geo-alt-fill",
      validate: () => form.city.trim().length > 0 && form.address.trim().length > 0,
      render: () => (
        <div className="flex flex-col gap-4">
          <Field label={t("modal.fieldCity")}>
            <Input
              autoFocus
              type="text"
              value={form.city}
              onChange={update("city")}
              placeholder={t("modal.cityPlaceholder")}
            />
          </Field>
          <Field label={t("modal.fieldAddress")} hint={t("modal.addressPrivacyHint")}>
            <Input
              type="text"
              value={form.address}
              onChange={update("address")}
              placeholder={t("modal.addressPlaceholder")}
            />
          </Field>
        </div>
      ),
    },
    isEdit && {
      key: "neighbourhood",
      icon: "geo-alt-fill",
      validate: () => true,
      render: () => (
        <div className="flex flex-col gap-3">
          <Field label={t("modal.fieldCity")}>
            <Input type="text" value={form.city} disabled readOnly />
          </Field>
          <Field label={t("modal.fieldNeighbourhood")}>
            <Input type="text" value={form.neighbourhood} disabled readOnly />
          </Field>
          <Field label={t("modal.fieldExactAddress")} hint={t("modal.addressPrivacyHint")}>
            <Input
              type="text"
              value={form.address}
              onChange={update("address")}
              placeholder={t("modal.addressPlaceholder")}
            />
          </Field>
        </div>
      ),
    },
    {
      key: "sizePrice",
      icon: "rulers",
      validate: () => {
        const range = priceRange(form.size);
        const price = effectivePrice(form);
        return Boolean(range) && price >= range.min && price <= range.max;
      },
      // An out-of-range price is already flagged under the price field.
      error: () => (priceRange(form.size) ? "" : t("wizard.stepRequired")),
      render: () => {
        const range = priceRange(form.size);
        const price = effectivePrice(form);
        const outOfRange = Boolean(range) && String(form.price).trim() !== "" && (price < range.min || price > range.max);
        return (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("modal.fieldSize")}>
              <Input autoFocus required type="number" min="1" value={form.size} onChange={update("size")} />
            </Field>
            <Field
              label={t("modal.fieldPrice")}
              hint={range ? t("wizard.priceSuggestionHint", range) : t("wizard.priceNeedsSize")}
              error={outOfRange ? t("wizard.priceOutOfRange", range) : undefined}
            >
              <Input
                type="number"
                min={range?.min ?? 1}
                max={range?.max}
                value={form.price}
                onChange={update("price")}
                placeholder={range ? String(range.suggested) : ""}
                invalid={outOfRange}
              />
            </Field>
          </div>
        );
      },
    },
    {
      key: "photos",
      icon: "camera",
      validate: () => form.photos.length > 0,
      render: () => (
        <PhotoUploader
          label={null}
          addLabel={t("modal.addPhotos")}
          hint=""
          photos={form.photos.map((p) => (p.kind === "existing" ? p.url : p.previewUrl))}
          onAdd={handlePhotosAdd}
          onRemove={removePhoto}
        />
      ),
    },
    {
      key: "description",
      icon: "chat-left-text",
      validate: () => form.description.trim().length > 0,
      render: () => (
        <Field label={null}>
          <Textarea
            autoFocus
            required
            rows={7}
            value={form.description}
            onChange={update("description")}
            placeholder={t("modal.descriptionPlaceholder")}
          />
        </Field>
      ),
    },
    {
      key: "review",
      icon: "check-circle",
      validate: () => isEdit || hostTermsAccepted,
      render: () => (
        <div className="flex flex-col gap-5">
          <div
            className="flex items-center gap-4 rounded-xl p-4"
            style={{ border: "var(--border-width-hairline) solid var(--border-subtle)" }}
          >
            <div
              className="shrink-0 overflow-hidden rounded-lg"
              style={{ width: 96, height: 72, background: "var(--surface-muted)" }}
            >
              {form.photos[0] && (
                <img
                  src={form.photos[0].kind === "existing" ? form.photos[0].url : form.photos[0].previewUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="m-0 truncate" style={{ fontSize: "var(--text-md)", fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
                {form.title}
              </h3>
              <div className="mt-1 flex flex-wrap gap-2">
                <Tag>{form.neighbourhood ? `${form.neighbourhood}, ${form.city}` : form.city}</Tag>
                <Tag>{t(`roomTypes.${form.type}`)}</Tag>
                <Tag>{form.size} m²</Tag>
              </div>
              <div className="mt-1">
                <PriceStamp amount={effectivePrice(form)} unit={t("perMonth")} />
              </div>
            </div>
          </div>

          {!isEdit && (
            <label className="flex items-start gap-2" style={{ fontSize: "var(--text-sm)" }}>
              <input
                type="checkbox"
                checked={hostTermsAccepted}
                onChange={(e) => setHostTermsAccepted(e.target.checked)}
                className="mt-1"
              />
              <span>
                {interpolateLinks(t("hostTerms.label"), {
                  terms: { label: t("legalTabTerms"), href: "/legal#terms" },
                })}
              </span>
            </label>
          )}
        </div>
      ),
    },
  ].filter(Boolean);

  const step = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;
  const isFirstStep = stepIndex === 0;

  const handleNext = () => {
    if (!step.validate()) {
      setStepError(
        step.error ? step.error() : step.key === "review" ? t("hostTerms.required") : t("wizard.stepRequired"),
      );
      return;
    }
    setStepError("");
    if (isLastStep) {
      submit();
    } else {
      setStepIndex((i) => i + 1);
    }
  };

  const handleBack = () => {
    setStepError("");
    setStepIndex((i) => Math.max(0, i - 1));
  };

  const progressPct = Math.round(((stepIndex + 1) / steps.length) * 100);

  return (
    <div className="flex min-h-screen flex-col" style={{ background: "var(--surface-sunken)" }}>
      <div style={{ height: 4, background: "var(--surface-muted)" }}>
        <div
          style={{
            height: "100%",
            width: `${progressPct}%`,
            background: "var(--brand)",
            transition: "width var(--duration-base) var(--ease-standard)",
          }}
        />
      </div>

      <div className="mx-auto w-full flex-1 px-4 sm:px-6" style={{ maxWidth: 640, paddingTop: "var(--space-8)", paddingBottom: "var(--space-20)" }}>
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={handleExit}
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--text-muted)", fontSize: "var(--text-sm)" }}
          >
            <Icon name="x-lg" /> {t("wizard.exit")}
          </button>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-subtle)" }}>
            {stepIndex + 1} / {steps.length}
          </span>
        </div>

        <div key={step.key} className="rounded-2xl p-6 sm:p-8" style={{ background: "var(--surface-card)", boxShadow: "var(--shadow-md)" }}>
          {step.icon && (
            <span
              className="mb-4 inline-flex items-center justify-center"
              style={{ width: 48, height: 48, borderRadius: "var(--radius-pill)", background: "var(--surface-brand-soft)", color: "var(--brand)" }}
            >
              <Icon name={step.icon} style={{ fontSize: 22 }} />
            </span>
          )}
          {step.key !== "intro" && (
            <h2 className="mb-1 mt-0" style={{ fontSize: "var(--text-2xl)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)" }}>
              {t(`wizard.${step.key}Title`)}
            </h2>
          )}
          {step.key !== "intro" && t(`wizard.${step.key}Body`) !== `wizard.${step.key}Body` && (
            <p className="mb-6 mt-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
              {t(`wizard.${step.key}Body`)}
            </p>
          )}

          {step.render()}

          {stepError && (
            <p className="mt-4 mb-0" style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>
              {stepError}
            </p>
          )}
        </div>
      </div>

      <div
        className="sticky bottom-0 flex items-center justify-between px-4 py-4 sm:px-6"
        style={{ background: "var(--surface-card)", borderTop: "var(--border-width-hairline) solid var(--border-subtle)" }}
      >
        <Button variant="outline" onClick={handleBack} disabled={isFirstStep || submitting}>
          {t("wizard.back")}
        </Button>
        <Button variant="primary" onClick={handleNext} disabled={submitting}>
          {isLastStep ? t(isEdit ? "modal.saveChanges" : "modal.publish") : t("wizard.next")}
        </Button>
      </div>
    </div>
  );
}
