import { useEffect, useMemo, useState } from "react";
import { useAuth } from "./auth/AuthContext";
import AuthModal from "./components/AuthModal";
import ChatModal from "./components/ChatModal";
import FavoritesModal from "./components/FavoritesModal";
import Footer from "./components/Footer";
import Header from "./components/Header";
import ListingCard from "./components/ListingCard";
import ListingDetailModal from "./components/ListingDetailModal";
import MapView from "./components/MapView";
import NewPasswordModal from "./components/NewPasswordModal";
import LegalPage from "./pages/LegalPage";
import ContactPage from "./pages/ContactPage";
import HowItWorksPage from "./pages/HowItWorksPage";
import AccountPage from "./pages/AccountPage";
import StowkeeperDashboard from "./pages/StowkeeperDashboard";
import StowkeeperListingWizard from "./pages/StowkeeperListingWizard";
import BecomeStowkeeperModal from "./components/BecomeStowkeeperModal";
import { COMMUNITY_AGREEMENT_VERSION } from "./lib/legal";
import { Button } from "./design-system/components/core/Button";
import { IconButton } from "./design-system/components/core/IconButton";
import { EmptyState } from "./design-system/components/overlays/EmptyState";
import { localizedText } from "./data/listings";
import { useLanguage } from "./i18n/LanguageContext";
import { navigate, usePath } from "./lib/navigation";
import { supabase } from "./lib/supabaseClient";
import { pseudonym } from "./lib/displayName";

const PAGE_TITLES = {
  "/legal": "legalTitle",
  "/contact": "contactTitle",
  "/how-it-works": "howTitle",
  "/account": "account.settings",
  "/stowkeeper": "stowkeeper.dashboardTitle",
};

function mapRow(row) {
  return { ...row, host: row.host_name };
}

function App() {
  const { t, locale } = useLanguage();
  const { user, passwordRecovery } = useAuth();
  const path = usePath();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [activeType, setActiveType] = useState("all");
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showMap, setShowMap] = useState(
    () => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches,
  );
  const [mapExpanded, setMapExpanded] = useState(false);
  const [highlightedId, setHighlightedId] = useState(null);
  const [selectedListing, setSelectedListing] = useState(null);
  const [showChatModal, setShowChatModal] = useState(false);
  const [chatConversationId, setChatConversationId] = useState(null);
  const [favoriteIds, setFavoriteIds] = useState(new Set());
  const [showFavoritesModal, setShowFavoritesModal] = useState(false);
  const [editingListing, setEditingListing] = useState(null);
  const [showBecomeStowkeeper, setShowBecomeStowkeeper] = useState(false);

  // Stowkeepers must have accepted the current community commitment; bumping
  // COMMUNITY_AGREEMENT_VERSION asks everyone to accept it again.
  const isStowkeeper =
    Boolean(user?.user_metadata?.stowkeeper_agreement_accepted_at) &&
    user?.user_metadata?.stowkeeper_agreement_version === COMMUNITY_AGREEMENT_VERSION;

  useEffect(() => {
    const titleKey = PAGE_TITLES[path];
    document.title = titleKey ? `${t(titleKey)} · Stoway` : "Stoway";
  }, [path, t]);

  useEffect(() => {
    if (path === "/account" && !user) {
      navigate("/");
      setShowAuthModal(true);
    }
  }, [path, user]);

  useEffect(() => {
    if (path !== "/stowkeeper" && path !== "/stowkeeper/listing") return;
    if (!user) {
      navigate("/");
      setShowAuthModal(true);
    } else if (!isStowkeeper) {
      setShowBecomeStowkeeper(true);
    }
  }, [path, user, isStowkeeper]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from("listings")
      .select("*")
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLoadError(error.message);
        } else {
          setListings(data.map(mapRow));
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredListings = useMemo(() => {
    const query = search.trim().toLowerCase();
    return listings.filter((listing) => {
      const matchesSearch =
        !query ||
        listing.neighbourhood.toLowerCase().includes(query) ||
        (listing.city ?? "").toLowerCase().includes(query) ||
        localizedText(listing.title, locale).toLowerCase().includes(query) ||
        localizedText(listing.description, locale).toLowerCase().includes(query);
      const matchesType = activeType === "all" || listing.type === activeType;
      return matchesSearch && matchesType;
    });
  }, [listings, search, activeType, locale]);

  useEffect(() => {
    if (!user) {
      setFavoriteIds(new Set());
      return;
    }
    supabase
      .from("favorites")
      .select("listing_id")
      .eq("user_id", user.id)
      .then(({ data }) => {
        setFavoriteIds(new Set((data ?? []).map((row) => row.listing_id)));
      });
  }, [user]);

  const handleToggleFavorite = async (listing) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    const isFavorite = favoriteIds.has(listing.id);
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (isFavorite) next.delete(listing.id);
      else next.add(listing.id);
      return next;
    });
    if (isFavorite) {
      await supabase
        .from("favorites")
        .delete()
        .eq("user_id", user.id)
        .eq("listing_id", listing.id);
    } else {
      await supabase
        .from("favorites")
        .insert({ user_id: user.id, listing_id: listing.id });
    }
  };

  // A listing picked on the map stays selected until another pin, the empty
  // map or its close button is clicked. It's dropped if a search or filter
  // hides it.
  const selectedMapListing = filteredListings.find((l) => l.id === highlightedId) ?? null;

  useEffect(() => {
    if (highlightedId === null || mapExpanded) return;
    document.getElementById("map-selection")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [highlightedId, mapExpanded]);

  const handleListingWizardDone = (row, action) => {
    if (action === "created") {
      setListings((prev) => [mapRow(row), ...prev]);
    } else if (action === "updated") {
      setListings((prev) => prev.map((l) => (l.id === row.id ? mapRow(row) : l)));
    }
    setEditingListing(null);
  };

  const handleDeleteListing = async (listing) => {
    if (!window.confirm(t("stowkeeper.deleteConfirm"))) return;
    const marker = "/listing-photos/";
    const paths = (listing.photos ?? [])
      .map((url) => {
        const idx = url.indexOf(marker);
        return idx === -1 ? null : url.slice(idx + marker.length);
      })
      .filter(Boolean);
    if (paths.length) {
      await supabase.storage.from("listing-photos").remove(paths);
    }
    const { error } = await supabase.from("listings").delete().eq("id", listing.id);
    if (!error) {
      setListings((prev) => prev.filter((l) => l.id !== listing.id));
    }
  };

  const handleRequest = async (listing) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (!listing.owner_id || listing.owner_id === user.id) return;

    setSelectedListing(null);

    const { data: existing } = await supabase
      .from("conversations")
      .select("*")
      .eq("listing_id", listing.id)
      .eq("guest_id", user.id)
      .maybeSingle();

    let conversation = existing;
    if (!conversation) {
      const { data: created, error } = await supabase
        .from("conversations")
        .insert({
          listing_id: listing.id,
          listing_title: localizedText(listing.title, "en"),
          host_id: listing.owner_id,
          host_name: pseudonym(listing.owner_id),
          guest_id: user.id,
          guest_name: pseudonym(user.id),
        })
        .select()
        .single();
      if (error) return;
      conversation = created;
    }

    setChatConversationId(conversation.id);
    setShowChatModal(true);
  };

  const handleListSpaceClick = () => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (isStowkeeper) {
      navigate("/stowkeeper");
      return;
    }
    setShowBecomeStowkeeper(true);
  };

  const handleStowkeeperDashboard = () => {
    navigate(path === "/stowkeeper" ? "/" : "/stowkeeper");
  };

  const handleAgreedToBecomeStowkeeper = () => {
    setShowBecomeStowkeeper(false);
    setEditingListing(null);
    navigate("/stowkeeper/listing");
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        search={search}
        onSearchChange={setSearch}
        activeType={activeType}
        onTypeChange={setActiveType}
        onListSpaceClick={handleListSpaceClick}
        onAuthClick={() => setShowAuthModal(true)}
        onChatClick={() => {
          setChatConversationId(null);
          setShowChatModal(true);
        }}
        onFavoritesClick={() =>
          user ? setShowFavoritesModal(true) : setShowAuthModal(true)
        }
        isStowkeeper={isStowkeeper}
        isOnStowkeeperPage={path === "/stowkeeper"}
        onStowkeeperDashboard={handleStowkeeperDashboard}
      />

      {path === "/legal" ? (
        <LegalPage />
      ) : path === "/contact" ? (
        <ContactPage />
      ) : path === "/how-it-works" ? (
        <HowItWorksPage onListSpaceClick={handleListSpaceClick} />
      ) : path === "/account" ? (
        <AccountPage />
      ) : path === "/stowkeeper/listing" ? (
        isStowkeeper && (
          <StowkeeperListingWizard
            listing={editingListing}
            onDone={handleListingWizardDone}
          />
        )
      ) : path === "/stowkeeper" ? (
        isStowkeeper && (
          <StowkeeperDashboard
            listings={listings.filter((l) => l.owner_id === user?.id)}
            onAddListing={() => {
              setEditingListing(null);
              navigate("/stowkeeper/listing");
            }}
            onEditListing={(listing) => {
              setEditingListing(listing);
              navigate("/stowkeeper/listing");
            }}
            onDeleteListing={handleDeleteListing}
          />
        )
      ) : (
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
              {filteredListings.length}{" "}
              {t(filteredListings.length === 1 ? "resultsOne" : "resultsOther")}
            </p>
            <Button
              variant="outline"
              size="sm"
              icon={showMap ? "list-ul" : "map"}
              onClick={() => {
                setShowMap((v) => !v);
                setMapExpanded(false);
              }}
            >
              {showMap ? t("hideMap") : t("showMap")}
            </Button>
          </div>

          {loadError && (
            <div
              className="mb-4 rounded-md p-4"
              style={{ fontSize: "var(--text-sm)", background: "var(--status-danger-soft)", color: "var(--status-danger)" }}
            >
              {loadError}
            </div>
          )}

          <div className={`flex flex-col gap-6 ${showMap ? "lg:flex-row" : ""}`}>
            {!(showMap && mapExpanded) && (
              <div className={showMap ? "lg:w-3/5" : "w-full"}>
                {loading ? (
                  <EmptyState icon="hourglass-split">…</EmptyState>
                ) : filteredListings.length === 0 ? (
                  <EmptyState
                    icon="search"
                    title={t("noResults")}
                    action={
                      <Button variant="outline" onClick={() => { setSearch(""); setActiveType("all"); }}>
                        {t("filterAll")}
                      </Button>
                    }
                  />
                ) : (
                  <>
                  {selectedMapListing && (
                    <div id="map-selection" className="mb-6" style={{ scrollMarginTop: 120 }}>
                      <ListingCard
                        featured
                        listing={selectedMapListing}
                        onClose={() => setHighlightedId(null)}
                        onOpen={setSelectedListing}
                        onRequest={handleRequest}
                        isFavorite={favoriteIds.has(selectedMapListing.id)}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    </div>
                  )}
                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${showMap ? "" : "lg:grid-cols-3"}`}
                    style={{ columnGap: "var(--gap-grid-x)", rowGap: "var(--gap-grid-y)" }}
                  >
                    {filteredListings.filter((l) => l.id !== selectedMapListing?.id).map((listing) => (
                      <ListingCard
                        key={listing.id}
                        listing={listing}
                        onOpen={setSelectedListing}
                        onRequest={handleRequest}
                        isFavorite={favoriteIds.has(listing.id)}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    ))}
                  </div>
                  </>
                )}
              </div>
            )}

            {showMap && (
              <div className={mapExpanded ? "w-full" : "order-first lg:order-none lg:w-2/5"}>
                <div
                  className={`sticky top-4 relative overflow-hidden h-[60vh] ${mapExpanded ? "lg:h-[80vh]" : "lg:h-[75vh]"}`}
                  style={{ borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-sm)" }}
                >
                  <span className="absolute left-3 top-3 z-10 hidden lg:block">
                    <IconButton
                      icon={mapExpanded ? "fullscreen-exit" : "arrows-fullscreen"}
                      variant="onimage"
                      label={mapExpanded ? t("collapseMap") : t("expandMap")}
                      onClick={() => setMapExpanded((v) => !v)}
                    />
                  </span>
                  <MapView
                    listings={filteredListings}
                    highlightedId={highlightedId}
                    onMarkerClick={setHighlightedId}
                    onMapClick={() => setHighlightedId(null)}
                    favoriteIds={favoriteIds}
                  />
                  {mapExpanded && selectedMapListing && (
                    <div className="absolute inset-x-16 top-3 z-10 mx-auto max-w-xl">
                      <ListingCard
                        featured
                        compact
                        listing={selectedMapListing}
                        onClose={() => setHighlightedId(null)}
                        onOpen={setSelectedListing}
                        onRequest={handleRequest}
                        isFavorite={favoriteIds.has(selectedMapListing.id)}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      )}

      <Footer onListSpaceClick={handleListSpaceClick} />

      {showBecomeStowkeeper && (
        <BecomeStowkeeperModal
          onClose={() => setShowBecomeStowkeeper(false)}
          onAgreed={handleAgreedToBecomeStowkeeper}
        />
      )}

      {passwordRecovery && <NewPasswordModal />}

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={() => setShowAuthModal(false)}
        />
      )}

      {selectedListing && (
        <ListingDetailModal
          listing={selectedListing}
          onClose={() => setSelectedListing(null)}
          onRequest={handleRequest}
          isFavorite={favoriteIds.has(selectedListing.id)}
          onToggleFavorite={handleToggleFavorite}
        />
      )}

      {showChatModal && (
        <ChatModal
          initialConversationId={chatConversationId}
          onClose={() => setShowChatModal(false)}
        />
      )}

      {showFavoritesModal && (
        <FavoritesModal
          listings={listings.filter((l) => favoriteIds.has(l.id))}
          onClose={() => setShowFavoritesModal(false)}
          onOpenListing={setSelectedListing}
          onRequest={handleRequest}
          favoriteIds={favoriteIds}
          onToggleFavorite={handleToggleFavorite}
        />
      )}
    </div>
  );
}

export default App;
