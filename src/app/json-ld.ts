/**
 * Structured data for search engines (schema.org), as types only: nothing of it is in the download.
 *
 *   jsonLd: { "@context": "https://schema.org", "@type": "Article", headline: data.title } satisfies ArticleJsonLd
 *
 * They have what search engines read. For more of schema.org, add it: `satisfies ProductJsonLd & { material: string }`.
 */
type OneOrMore<T> = T | readonly T[];
type SchemaValue<Name extends string> = Name | `https://schema.org/${Name}`;

interface Thing<Type extends string> {
  "@type": Type;
  /** An address that names this thing, so others can refer to it: `{ "@id": "https://example.com/#shop" }`. */
  "@id"?: string;
}
interface Document { "@context": "https://schema.org" }
/** Something that is described elsewhere on the page. */
export interface JsonLdReference { "@id": string; "@type"?: undefined }

interface Named {
  name: string;
  /** A full address, with "https://". */
  url?: string;
  /** Full addresses of the same one elsewhere, such as a profile. */
  sameAs?: OneOrMore<string>;
}
interface PersonJsonLd extends Thing<"Person">, Named {
  jobTitle?: string;
  image?: string;
}
interface CompanyJsonLd extends Thing<"Organization">, Named { logo?: Picture }
type PersonOrCompany = PersonJsonLd | CompanyJsonLd | JsonLdReference;

/** A full address, or one with its size. */
type Picture = string | (Thing<"ImageObject"> & { url: string; width?: number; height?: number; caption?: string });

interface AddressJsonLd extends Thing<"PostalAddress"> {
  streetAddress?: string;
  /** The town. */
  addressLocality?: string;
  addressRegion?: string;
  postalCode?: string;
  /** Two letters, such as "ID". */
  addressCountry?: string;
}
interface RatingJsonLd extends Thing<"AggregateRating"> {
  ratingValue: number | string;
  /** How many gave one. Search engines need this or `reviewCount`. */
  ratingCount?: number;
  reviewCount?: number;
  /** Defaults to 5. */
  bestRating?: number;
  worstRating?: number;
}
interface ReviewJsonLd extends Thing<"Review"> {
  author: PersonOrCompany;
  reviewRating?: Thing<"Rating"> & { ratingValue: number | string; bestRating?: number; worstRating?: number };
  name?: string;
  reviewBody?: string;
  /** Such as "2026-12-28". */
  datePublished?: string;
}

type Availability = SchemaValue<"InStock" | "OutOfStock" | "PreOrder" | "BackOrder" | "SoldOut" | "Discontinued" | "InStoreOnly" | "OnlineOnly" | "LimitedAvailability">;
interface OfferJsonLd extends Thing<"Offer"> {
  /** Without a currency sign, and with a point for decimals: 51.25. 0 is free. */
  price: number | string;
  /** Three letters, such as "IDR". */
  priceCurrency: string;
  availability?: Availability;
  /** Such as "2026-12-28". */
  priceValidUntil?: string;
  /** When the sale begins: a time with its zone. */
  validFrom?: string;
  url?: string;
  itemCondition?: SchemaValue<"NewCondition" | "UsedCondition" | "RefurbishedCondition" | "DamagedCondition">;
  seller?: PersonOrCompany;
}
interface OffersJsonLd extends Thing<"AggregateOffer"> {
  lowPrice: number | string;
  highPrice?: number | string;
  priceCurrency: string;
  offerCount?: number;
}

/** A post, a guide, or news. */
export interface ArticleJsonLd extends Document, Thing<"Article" | "NewsArticle" | "BlogPosting"> {
  headline: string;
  description?: string;
  image?: OneOrMore<Picture>;
  /** A time with its zone, such as "2026-12-28T08:00:00+07:00", or a day. */
  datePublished?: string;
  dateModified?: string;
  /** One entry for each. */
  author?: OneOrMore<PersonOrCompany>;
  publisher?: PersonOrCompany;
  mainEntityOfPage?: string;
}

/** Where a page belongs, from the start page down. */
export interface BreadcrumbListJsonLd extends Document, Thing<"BreadcrumbList"> {
  itemListElement: readonly (Thing<"ListItem"> & {
    /** Counts from 1. */
    position: number;
    name: string;
    /** A full address. The last one, the page itself, can do without. */
    item?: string;
  })[];
}

/** Search engines only show one that has `offers`, `review`, or `aggregateRating`. */
export interface ProductJsonLd extends Document, Thing<"Product"> {
  name: string;
  description?: string;
  image?: OneOrMore<Picture>;
  url?: string;
  offers?: OneOrMore<OfferJsonLd> | OffersJsonLd;
  review?: OneOrMore<ReviewJsonLd>;
  aggregateRating?: RatingJsonLd;
  brand?: Thing<"Brand"> & { name: string };
  /** Your own number of it. */
  sku?: string;
  /** The number under the bar code. */
  gtin?: string;
  /** The number of whoever makes it. */
  mpn?: string;
  category?: string;
  color?: string;
}

/** Who is behind the site. Belongs on the start page, or on the one about you. For another type: `OrganizationJsonLd<"NGO">`. */
export interface OrganizationJsonLd<Type extends string = "Organization" | "Corporation" | "OnlineBusiness" | "OnlineStore" | "NewsMediaOrganization" | "EducationalOrganization"> extends Document, Thing<Type>, Named {
  legalName?: string;
  alternateName?: string;
  description?: string;
  logo?: Picture;
  email?: string;
  /** With the code of the country: "+62 21 555 0100". */
  telephone?: string;
  address?: OneOrMore<AddressJsonLd>;
  contactPoint?: OneOrMore<Thing<"ContactPoint"> & { contactType?: string; telephone?: string; email?: string; areaServed?: OneOrMore<string>; availableLanguage?: OneOrMore<string> }>;
  foundingDate?: string;
  taxID?: string;
  vatID?: string;
}

/** Questions with their answers, which have to be on the page as well. Google no longer shows them in its results since May 2026. */
export interface FaqPageJsonLd extends Document, Thing<"FAQPage"> {
  mainEntity: readonly (Thing<"Question"> & { name: string; acceptedAnswer: Thing<"Answer"> & { text: string } })[];
}

interface PlaceJsonLd extends Thing<"Place"> {
  name?: string;
  address: string | AddressJsonLd;
}
interface OnlinePlaceJsonLd extends Thing<"VirtualLocation"> { url: string }
/** Google only shows those that take place somewhere, so with a `Place`. */
export interface EventJsonLd<Type extends string = "Event" | "BusinessEvent" | "EducationEvent" | "ExhibitionEvent" | "Festival" | "MusicEvent" | "SportsEvent" | "TheaterEvent"> extends Document, Thing<Type> {
  name: string;
  /** A time with its zone, such as "2026-12-28T19:00:00+07:00", or a day when the time is not known. */
  startDate: string;
  endDate?: string;
  location: OneOrMore<PlaceJsonLd | OnlinePlaceJsonLd>;
  description?: string;
  image?: OneOrMore<Picture>;
  url?: string;
  eventStatus?: SchemaValue<"EventScheduled" | "EventCancelled" | "EventPostponed" | "EventRescheduled">;
  /** Only with "EventRescheduled". */
  previousStartDate?: string;
  eventAttendanceMode?: SchemaValue<"OfflineEventAttendanceMode" | "OnlineEventAttendanceMode" | "MixedEventAttendanceMode">;
  offers?: OneOrMore<OfferJsonLd>;
  organizer?: PersonOrCompany;
  performer?: OneOrMore<PersonOrCompany | (Thing<"PerformingGroup" | "MusicGroup"> & { name: string; url?: string })>;
}

type Weekday = SchemaValue<"Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday">;
/** A place that people can visit. Take the type that fits best. For one that is not in the list: `LocalBusinessJsonLd<"TattooParlor">`. */
export interface LocalBusinessJsonLd<
  Type extends string = "LocalBusiness" | "Store" | "Restaurant" | "CafeOrCoffeeShop" | "Bakery" | "BarOrPub" | "Hotel" | "ClothingStore" | "GroceryStore" | "HairSalon" | "Dentist" | "MedicalClinic" | "Pharmacy" |
    "AutoRepair" | "RealEstateAgent" | "LegalService" | "TravelAgency" | "ExerciseGym" | "ProfessionalService",
> extends Document, Thing<Type>, Named {
  address: AddressJsonLd;
  description?: string;
  image?: OneOrMore<Picture>;
  /** With the code of the country: "+62 21 555 0100". */
  telephone?: string;
  email?: string;
  /** Such as "$$", or "$10-15". */
  priceRange?: string;
  /** With five decimals or more. */
  geo?: Thing<"GeoCoordinates"> & { latitude: number; longitude: number };
  openingHoursSpecification?: OneOrMore<Thing<"OpeningHoursSpecification"> & {
    dayOfWeek?: OneOrMore<Weekday>;
    /** Such as "09:00". */
    opens: string;
    closes: string;
    /** For a season or a holiday, such as "2026-12-28". */
    validFrom?: string;
    validThrough?: string;
  }>;
  servesCuisine?: OneOrMore<string>;
  /** The full address of the menu. */
  menu?: string;
  aggregateRating?: RatingJsonLd;
  review?: OneOrMore<ReviewJsonLd>;
}

/** The name of the site in search results. Belongs on the start page. */
export interface WebSiteJsonLd extends Document, Thing<"WebSite"> {
  name: string;
  /** The full address of the start page. */
  url: string;
  /** Other names, the best one first. */
  alternateName?: OneOrMore<string>;
  publisher?: PersonOrCompany;
  inLanguage?: OneOrMore<string>;
}

/** Any of them, told apart by "@type". */
export type JsonLd =
  | ArticleJsonLd | BreadcrumbListJsonLd | ProductJsonLd | OrganizationJsonLd | FaqPageJsonLd | EventJsonLd | LocalBusinessJsonLd | WebSiteJsonLd;
