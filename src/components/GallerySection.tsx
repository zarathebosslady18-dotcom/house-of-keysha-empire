import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import {
  BECKY_MEDIA,
  DUO_MEDIA,
  GALLERY_MEDIA,
  KEYSHA_MEDIA,
  type EditorialMediaItem,
  type GalleryCategory,
} from '../lib/media';
import {
  PACKAGES,
  formatMoney,
  type CurrencyCode,
  type SessionPackage,
} from '../shared/catalog';

type GalleryFilter = 'keysha' | 'duo' | 'becky' | 'all';

const INITIAL_VISIBLE_COUNT = 8;

interface GallerySectionProps {
  currency: CurrencyCode;
  onBookPackage: (pkg: SessionPackage) => void;
}

const PACKAGE_BY_ID = new Map<string, SessionPackage>(PACKAGES.map((p) => [p.id, p]));

export function GallerySection({ currency, onBookPackage }: GallerySectionProps) {
  const [filter, setFilter] = useState<GalleryFilter>('keysha');
  const [serviceFilterId, setServiceFilterId] = useState<string>('all');
  const [expanded, setExpanded] = useState(false);
  const [srcOverrides, setSrcOverrides] = useState<Record<string, string>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const categoryItems = useMemo(() => {
    if (filter === 'all') return GALLERY_MEDIA;
    return GALLERY_MEDIA.filter((item) => item.category === (filter as GalleryCategory));
  }, [filter]);

  const linkedPackageOptions = useMemo(() => {
    if (filter === 'all' || filter === 'duo') return [];
    const seen = new Set<string>();
    const options: SessionPackage[] = [];
    for (const item of categoryItems) {
      if (!seen.has(item.linkedPackageId)) {
        seen.add(item.linkedPackageId);
        const pkg = PACKAGE_BY_ID.get(item.linkedPackageId);
        if (pkg) options.push(pkg);
      }
    }
    return options;
  }, [categoryItems, filter]);

  const filteredItems = useMemo(() => {
    if (serviceFilterId === 'all') return categoryItems;
    return categoryItems.filter((item) => item.linkedPackageId === serviceFilterId);
  }, [categoryItems, serviceFilterId]);

  const visibleItems = useMemo(() => {
    if (expanded || filteredItems.length <= INITIAL_VISIBLE_COUNT) return filteredItems;
    return filteredItems.slice(0, INITIAL_VISIBLE_COUNT);
  }, [filteredItems, expanded]);

  const activeLightbox: EditorialMediaItem | null =
    activeIndex !== null ? filteredItems[activeIndex] ?? null : null;

  const activeLightboxPackage: SessionPackage | null = activeLightbox
    ? PACKAGE_BY_ID.get(activeLightbox.linkedPackageId) ?? null
    : null;

  useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIndex(null);
      if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => (prev === null ? null : (prev + 1) % filteredItems.length));
      }
      if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) =>
          prev === null ? null : (prev - 1 + filteredItems.length) % filteredItems.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, filteredItems.length]);

  const handleImageError = (item: EditorialMediaItem) => {
    const currentSrc = srcOverrides[item.id] ?? item.src;
    if (item.thumbSrc && currentSrc !== item.thumbSrc) {
      setSrcOverrides((prev) => ({ ...prev, [item.id]: item.thumbSrc! }));
      return;
    }
    setFailedIds((prev) => ({ ...prev, [item.id]: true }));
  };

  const handleTabChange = (nextFilter: GalleryFilter) => {
    setFilter(nextFilter);
    setServiceFilterId('all');
    setExpanded(false);
    setActiveIndex(null);
  };

  return (
    <section id="gallery" className="border-t border-[#1c1c28] py-16 sm:py-20 lg:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-medium tracking-[0.2em] text-[#f07eb0]">
              01. Inside the Empire
            </p>
            <h2 className="mt-2 font-display text-4xl font-semibold text-[#f4f1fa] sm:text-5xl">
              Mistress Keysha &amp; Becky
            </h2>
          </div>

          <div className="flex flex-col items-start gap-3 lg:items-end">
            <p className="max-w-md text-sm leading-relaxed text-[#928ea3] lg:text-right">
              Every frame is linked directly to its corresponding session—gold for Mistress
              Keysha’s domination menu, pink for Becky’s solo &amp; muse services.
            </p>

            {/* Interactive Gallery Filter Tabs */}
            <div
              role="group"
              aria-label="Filter gallery collection"
              className="flex flex-wrap items-center gap-1 rounded-md border border-[#232331] bg-[#111118] p-1"
            >
              {(
                [
                  {
                    id: 'keysha',
                    label: `Mistress Keysha (${KEYSHA_MEDIA.length})`,
                    activeClass: 'bg-[#e8b84b] font-semibold text-[#09090d]',
                  },
                  {
                    id: 'becky',
                    label: `Becky (${BECKY_MEDIA.length})`,
                    activeClass: 'bg-[#f07eb0] font-semibold text-[#09090d]',
                  },
                  {
                    id: 'duo',
                    label: `Keysha & Becky (${DUO_MEDIA.length})`,
                    activeClass:
                      'bg-gradient-to-r from-[#e8b84b] to-[#f07eb0] font-semibold text-[#09090d]',
                  },
                  {
                    id: 'all',
                    label: `All (${GALLERY_MEDIA.length})`,
                    activeClass: 'bg-[#232331] font-semibold text-[#f4f1fa]',
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`min-h-[36px] rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    filter === tab.id ? tab.activeClass : 'text-[#928ea3] hover:text-[#ece9f2]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Linked Service Spotlight Bar for Becky or Mistress Keysha */}
        {filter === 'becky' && (
          <div className="mb-8 rounded-lg border border-[#f07eb0]/40 bg-[#14111a] p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f07eb0]">
                  Becky · Solo &amp; Duo Muse Services
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#c9c5d8]">
                  Becky specializes in <strong className="text-[#f7b3d1]">Catgirl &amp; Pet Roleplay</strong>,{' '}
                  <strong className="text-[#f7b3d1]">Oral Devotion</strong> (deep throat, blowjob,
                  facial worship, rimming), <strong className="text-[#f7b3d1]">Private Filmed Pornstar</strong>{' '}
                  sessions, and <strong className="text-[#f7b3d1]">Royal Duo</strong> appointments alongside
                  Mistress Keysha. Filter her gallery by linked service or book directly:
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setServiceFilterId('all');
                    setExpanded(false);
                    setActiveIndex(null);
                  }}
                  className={`min-h-[34px] rounded border px-3 py-1 text-xs font-medium transition-colors ${
                    serviceFilterId === 'all'
                      ? 'border-[#f07eb0] bg-[#f07eb0] font-semibold text-[#09090d]'
                      : 'border-[#2c2536] bg-[#0d0d14] text-[#d0cce0] hover:border-[#f07eb0]/60'
                  }`}
                >
                  All Becky ({BECKY_MEDIA.length})
                </button>
                {linkedPackageOptions.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => {
                      setServiceFilterId(pkg.id);
                      setExpanded(false);
                      setActiveIndex(null);
                    }}
                    className={`min-h-[34px] rounded border px-3 py-1 text-xs font-medium transition-colors ${
                      serviceFilterId === pkg.id
                        ? 'border-[#f07eb0] bg-[#f07eb0] font-semibold text-[#09090d]'
                        : 'border-[#2c2536] bg-[#0d0d14] text-[#d0cce0] hover:border-[#f07eb0]/60'
                    }`}
                  >
                    {pkg.name} · {formatMoney(pkg.price, currency)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {filter === 'keysha' && (
          <div className="mb-8 rounded-lg border border-[#e8b84b]/35 bg-[#14131a] p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#e8b84b]">
                  Mistress Keysha · Domination &amp; Control Services
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#c9c5d8]">
                  Mistress Keysha leads <strong className="text-[#f5d47a]">Collar &amp; Leash</strong>,{' '}
                  <strong className="text-[#f5d47a]">Bondage &amp; Gag</strong>,{' '}
                  <strong className="text-[#f5d47a]">Impact Play</strong>,{' '}
                  <strong className="text-[#f5d47a]">Foot Worship</strong>,{' '}
                  <strong className="text-[#f5d47a]">Orgasm Denial</strong>, and{' '}
                  <strong className="text-[#f5d47a]">Verbal Control</strong>. Filter by her linked
                  sessions:
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setServiceFilterId('all');
                    setExpanded(false);
                    setActiveIndex(null);
                  }}
                  className={`min-h-[34px] rounded border px-3 py-1 text-xs font-medium transition-colors ${
                    serviceFilterId === 'all'
                      ? 'border-[#e8b84b] bg-[#e8b84b] font-semibold text-[#09090d]'
                      : 'border-[#2c2a36] bg-[#0d0d14] text-[#d0cce0] hover:border-[#e8b84b]/60'
                  }`}
                >
                  All Keysha ({KEYSHA_MEDIA.length})
                </button>
                {linkedPackageOptions.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => {
                      setServiceFilterId(pkg.id);
                      setExpanded(false);
                      setActiveIndex(null);
                    }}
                    className={`min-h-[34px] rounded border px-3 py-1 text-xs font-medium transition-colors ${
                      serviceFilterId === pkg.id
                        ? 'border-[#e8b84b] bg-[#e8b84b] font-semibold text-[#09090d]'
                        : 'border-[#2c2a36] bg-[#0d0d14] text-[#d0cce0] hover:border-[#e8b84b]/60'
                    }`}
                  >
                    {pkg.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {visibleItems.map((item, idx) => {
            const hasFailed = Boolean(failedIds[item.id]);
            const resolvedSrc = srcOverrides[item.id] ?? item.src;
            const linkedPkg = PACKAGE_BY_ID.get(item.linkedPackageId);
            const isBecky = item.category === 'becky';
            const isDuo = item.category === 'duo';

            return (
              <figure
                key={item.id}
                className={`group flex flex-col overflow-hidden rounded-lg border bg-[#111118] transition-colors duration-200 ${
                  isBecky
                    ? 'border-[#f07eb0]/25 hover:border-[#f07eb0]/75'
                    : isDuo
                      ? 'border-[#e8b84b]/35 hover:border-[#f07eb0]/75'
                      : 'border-[#232331] hover:border-[#e8b84b]/65'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`View ${item.title} (${item.linkedServiceLabel}) full size`}
                  className="relative aspect-[3/4] w-full overflow-hidden bg-[#0d0d14] text-left"
                >
                  {!hasFailed ? (
                    <img
                      src={resolvedSrc}
                      alt={item.alt}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                      onError={() => handleImageError(item)}
                      className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#1a1523] to-[#0d0d14] p-4 text-center">
                      <span
                        className={`font-display text-lg sm:text-2xl ${
                          isBecky ? 'text-[#f07eb0]' : 'text-[#e8b84b]'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="mt-1.5 text-xs text-[#928ea3]">
                        {item.linkedServiceLabel}
                      </span>
                    </div>
                  )}

                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#09090d]/95 via-[#09090d]/45 to-transparent"
                  />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 sm:p-3.5">
                    <div className="min-w-0">
                      <span
                        className={`block truncate text-[10px] font-semibold uppercase tracking-[0.14em] ${
                          isBecky
                            ? 'text-[#f07eb0]'
                            : isDuo
                              ? 'text-[#f5d47a]'
                              : 'text-[#e8b84b]'
                        }`}
                      >
                        {isBecky ? 'Becky' : isDuo ? 'Keysha & Becky' : 'Mistress Keysha'}
                      </span>
                      <p className="truncate font-display text-base font-medium text-[#f4f1fa] sm:text-lg">
                        {item.title}
                      </p>
                    </div>
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#09090d]/80 text-[#ece9f2] opacity-85 transition-opacity group-hover:opacity-100">
                      <Expand className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </button>

                {/* Direct linked-service action strip under each photo */}
                {linkedPkg && (
                  <button
                    type="button"
                    onClick={() => onBookPackage(linkedPkg)}
                    className={`flex min-h-[38px] items-center justify-between gap-2 border-t px-3 py-2 text-left text-[11px] transition-colors ${
                      isBecky
                        ? 'border-[#f07eb0]/20 bg-[#141019] text-[#f7b3d1] hover:bg-[#f07eb0] hover:text-[#09090d]'
                        : 'border-[#232331] bg-[#101017] text-[#d5cfa8] hover:bg-[#e8b84b] hover:text-[#09090d]'
                    }`}
                  >
                    <span className="truncate font-medium">{item.linkedServiceLabel}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono font-semibold">
                      {formatMoney(linkedPkg.price, currency)}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </button>
                )}
              </figure>
            );
          })}
        </div>

        {filteredItems.length > INITIAL_VISIBLE_COUNT && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-md border bg-[#111118] px-6 py-2.5 text-xs font-semibold tracking-wide transition-colors ${
                filter === 'becky'
                  ? 'border-[#f07eb0]/60 text-[#f7b3d1] hover:bg-[#f07eb0] hover:text-[#09090d]'
                  : 'border-[#e8b84b]/55 text-[#f5d47a] hover:bg-[#e8b84b] hover:text-[#09090d]'
              }`}
            >
              {expanded
                ? 'Show Fewer Photos'
                : `View All ${filteredItems.length} Photos in Collection`}
            </button>
          </div>
        )}
      </div>

      {/* Lightbox with keyboard & arrow navigation + direct linked service booking */}
      {activeLightbox && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightbox.title}
          onClick={() => setActiveIndex(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050509]/94 p-3 backdrop-blur-sm sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#232331] bg-[#111118]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#232331] px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p
                  className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${
                    activeLightbox.category === 'becky' ? 'text-[#f07eb0]' : 'text-[#e8b84b]'
                  }`}
                >
                  {activeLightbox.category === 'becky'
                    ? 'Becky · Linked Service'
                    : activeLightbox.category === 'duo'
                      ? 'Mistress Keysha & Becky · Duo'
                      : 'Mistress Keysha · Linked Service'}
                </p>
                <h3 className="truncate font-display text-xl font-semibold text-[#f4f1fa]">
                  {activeLightbox.title}
                </h3>
                <p className="truncate text-xs text-[#928ea3]">
                  {activeIndex + 1} / {filteredItems.length} · {activeLightbox.caption}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                aria-label="Close image preview"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#232331] text-[#ece9f2] transition-colors hover:border-[#e8b84b] hover:text-[#e8b84b]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative flex flex-1 items-center justify-center overflow-auto bg-[#09090d] p-3 sm:p-5">
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((activeIndex - 1 + filteredItems.length) % filteredItems.length)
                }
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md border border-[#232331] bg-[#09090d]/80 text-[#ece9f2] hover:border-[#e8b84b]"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <img
                src={srcOverrides[activeLightbox.id] ?? activeLightbox.src}
                alt={activeLightbox.alt}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[66vh] w-auto rounded object-contain"
              />

              <button
                type="button"
                onClick={() => setActiveIndex((activeIndex + 1) % filteredItems.length)}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md border border-[#232331] bg-[#09090d]/80 text-[#ece9f2] hover:border-[#e8b84b]"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            {activeLightboxPackage && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#232331] bg-[#13121b] px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#f4f1fa]">
                    {activeLightboxPackage.name}{' '}
                    <span className="font-mono text-[#928ea3]">
                      ({activeLightboxPackage.defaultHours === 0.5
                        ? '30 min'
                        : `${activeLightboxPackage.defaultHours} hr`}
                      )
                    </span>
                  </p>
                  <p className="truncate text-[11px] text-[#928ea3]">
                    {activeLightboxPackage.services.join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveIndex(null);
                    onBookPackage(activeLightboxPackage);
                  }}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    activeLightbox.category === 'becky'
                      ? 'bg-[#f07eb0] text-[#09090d] hover:bg-[#f7a8ca]'
                      : 'bg-[#e8b84b] text-[#09090d] hover:bg-[#f5d47a]'
                  }`}
                >
                  Book {activeLightboxPackage.name} ·{' '}
                  {formatMoney(activeLightboxPackage.price, currency)}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
