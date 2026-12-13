import { Link, router } from 'expo-router';
import Head from 'expo-router/head';
import { ArrowDownRight, ArrowRight, CalendarDays, Clock3, Eye, Mail, MapPin, Phone } from 'lucide-react-native';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppButton, Card } from '@/components/ui';
import { clinicBrand } from '@/constants/clinic-brand';
import { theme } from '@/constants/theme';
import { getClinicDays, getClinicHours } from '@/lib/public-tenant';
import { useCompactLayout } from '@/lib/use-compact-layout';

const eyeCareServices = [
  'Microphaco cataract surgery',
  'Laser phaco procedures',
  'Slit-lamp examination',
  'Ocular allergy care',
  'Myopia control',
  'Vitreoretinal and uvea care',
  'Cornea and ocular-surface care',
  'Refractive and cataract procedures',
  'General eye check-up',
];

const procedureNote = 'Surgical and laser options are discussed following an individual clinical assessment.';

function openExternalLink(url: string) {
  void Linking.openURL(url).catch(() => {
    Alert.alert('Link unavailable', 'This clinic link could not be opened on your device.');
  });
}

function LogoMark({ inverse = false }: { inverse?: boolean }) {
  return (
    <View style={[styles.logoMark, inverse && styles.logoMarkInverse]}>
      <Eye size={26} color={inverse ? theme.color.white : theme.color.navy} strokeWidth={1.7} />
      <View style={styles.logoPupil} />
    </View>
  );
}

function BrandLockup({ inverse = false }: { inverse?: boolean }) {
  return (
    <View style={styles.brandLockup}>
      <LogoMark inverse={inverse} />
      <View>
        <Text style={[styles.brandName, inverse && styles.inverseText]}>DR. TANVI&apos;S</Text>
        <Text style={[styles.brandCaption, inverse && styles.inverseCaption]}>EYE CARE</Text>
      </View>
    </View>
  );
}

function PageHeader({ compact }: { compact: boolean }) {
  return (
    <View style={[styles.header, compact && styles.headerCompact]}>
      <Link href="/" style={styles.headerBrand}>
        <BrandLockup />
      </Link>
      <View style={styles.headerActions}>
        {!compact ? (
          <>
            <Pressable onPress={() => router.push('/appointments')} style={styles.headerLink}>
              <Text style={styles.headerLinkText}>Locations & hours</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/login')} style={styles.headerLink}>
              <Text style={styles.headerLinkText}>Staff sign in</Text>
            </Pressable>
          </>
        ) : null}
        <AppButton compact onPress={() => router.push('/book')}>
          Book a visit
        </AppButton>
      </View>
    </View>
  );
}

function PageFooter() {
  return (
    <View style={styles.footer}>
      <View style={styles.footerInner}>
        <BrandLockup inverse />
        <Text style={styles.footerCopy}>
          {clinicBrand.doctorName} · {clinicBrand.doctorRole} · Goa
        </Text>
        <View style={styles.footerLinks}>
          <Pressable onPress={() => router.push('/appointments')}>
            <Text style={styles.footerLink}>Contact & locations</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/login')}>
            <Text style={styles.footerLink}>Staff portal</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function LocationCard({ index, compact }: { index: number; compact: boolean }) {
  const location = clinicBrand.locations[index];
  if (!location) return null;
  const scheduleClinic = {
    id: location.id,
    slug: location.slug,
    name: location.name,
    address: location.address,
    phone: location.phone,
    map_url: location.mapUrl,
    schedules: location.schedules,
  };
  const days = getClinicDays(scheduleClinic);
  const hours = getClinicHours(scheduleClinic);

  return (
    <Card style={[styles.locationCard, compact && styles.locationCardCompact]}>
      <View style={styles.locationTop}>
        <View style={styles.locationIcon}><MapPin size={19} color={theme.color.green} /></View>
        <View style={styles.locationTitleWrap}>
          <Text style={styles.locationEyebrow}>{location.shortName.toUpperCase()}</Text>
          <Text style={styles.locationName}>{location.name}</Text>
        </View>
      </View>
      <Text style={styles.locationAddress}>{location.address}</Text>
      <View style={styles.scheduleRow}>
        <Clock3 size={15} color={theme.color.green} />
        <View style={styles.scheduleCopy}>
          <Text style={styles.scheduleDays}>{days.join(' · ') || 'Hours to be confirmed'}</Text>
          <Text style={styles.scheduleHours}>{hours || 'Please call to confirm timings.'}</Text>
        </View>
      </View>
      <View style={styles.locationActions}>
        <Pressable onPress={() => openExternalLink(`tel:${location.phone.replace(/[^\d+]/g, '')}`)} style={styles.locationAction}>
          <Phone size={15} color={theme.color.green} />
          <Text style={styles.locationActionText}>{location.phone}</Text>
        </Pressable>
        <Pressable onPress={() => openExternalLink(location.mapUrl)} style={styles.locationAction}>
          <MapPin size={15} color={theme.color.green} />
          <Text style={styles.locationActionText}>Map</Text>
        </Pressable>
      </View>
      <AppButton compact variant="outline" onPress={() => router.push(`/book?clinic=${location.slug}` as never)}>
        Book at this location
      </AppButton>
    </Card>
  );
}

export function DrTanviPublicHome() {
  const compact = useCompactLayout();
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageContent}>
      <Head>
        <title>Dr. Tanvi&apos;s Eye Care | Ophthalmology in Goa</title>
        <meta name="description" content="Consultant ophthalmology and eye-care services with Dr. Tanvi Poy Raiturkar at Panaji and Healthway Hospital, Goa." />
        <meta property="og:title" content="Dr. Tanvi&apos;s Eye Care" />
        <meta property="og:description" content="Eye care consultations at Panaji and Healthway Hospital, Goa." />
      </Head>
      <PageHeader compact={compact} />

      <View style={[styles.hero, compact && styles.heroCompact]}>
        <View style={[styles.heroCopy, compact && styles.heroCopyCompact]}>
          <View style={styles.eyebrowPill}>
            <Eye size={14} color={theme.color.green} />
            <Text style={styles.eyebrowText}>OPHTHALMOLOGY · PANAJI & GOA VELHA</Text>
          </View>
          <Text style={[styles.heroTitle, compact && styles.heroTitleCompact]}>
            See clearly.{'\n'}<Text style={styles.heroAccent}>Feel cared for.</Text>
          </Text>
          <Text style={styles.heroDescription}>
            A considered, personal approach to eye care with Dr. Tanvi Poy Raiturkar.
          </Text>
          <View style={[styles.heroActions, compact && styles.heroActionsCompact]}>
            <AppButton onPress={() => router.push('/book')} icon={<CalendarDays size={16} color={theme.color.white} />}>
              Book an appointment
            </AppButton>
            <Pressable onPress={() => router.push('/appointments')} style={styles.textAction}>
              <Text style={styles.textActionText}>View locations & timings</Text>
              <ArrowRight size={16} color={theme.color.green} />
            </Pressable>
          </View>
          <View style={styles.heroContact}>
            <Pressable onPress={() => openExternalLink(`tel:${clinicBrand.phone.replace(/[^\d+]/g, '')}`)} style={styles.contactInline}>
              <Phone size={15} color={theme.color.green} />
              <Text style={styles.contactInlineText}>{clinicBrand.phone}</Text>
            </Pressable>
            <Text style={styles.contactDivider}>·</Text>
            <Pressable onPress={() => openExternalLink(`mailto:${clinicBrand.email}`)} style={styles.contactInline}>
              <Mail size={15} color={theme.color.green} />
              <Text style={styles.contactInlineText}>{clinicBrand.email}</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.heroArt, compact && styles.heroArtCompact]}>
          <View style={[styles.orbit, styles.orbitOuter]} />
          <View style={[styles.orbit, styles.orbitInner]} />
          <View style={styles.eyeDisc}>
            <Eye size={compact ? 112 : 154} color={theme.color.navy} strokeWidth={1.1} />
            <View style={styles.eyeIris}><View style={styles.eyePupil} /></View>
          </View>
          <View style={styles.heroArtLabel}>
            <Text style={styles.artLabelOverline}>DR. TANVI&apos;S</Text>
            <Text style={styles.artLabelMain}>EYE CARE</Text>
          </View>
          <View style={styles.experienceBadge}>
            <Text style={styles.experienceNumber}>12</Text>
            <Text style={styles.experienceLabel}>years of{'\n'}experience</Text>
          </View>
        </View>
      </View>

      <View style={[styles.credentialStrip, compact && styles.credentialStripCompact]}>
        <View style={styles.credentialItem}>
          <Text style={styles.credentialValue}>MS</Text>
          <Text style={styles.credentialCaption}>Ophthalmology</Text>
        </View>
        <View style={styles.credentialDivider} />
        <View style={styles.credentialItem}>
          <Text style={styles.credentialValue}>DNB</Text>
          <Text style={styles.credentialCaption}>FICO (UK) · MRCS (Ed)</Text>
        </View>
        <View style={styles.credentialDivider} />
        <View style={styles.credentialItem}>
          <Text style={styles.credentialValue}>2</Text>
          <Text style={styles.credentialCaption}>Goa clinic locations</Text>
        </View>
      </View>

      <View style={[styles.section, compact && styles.sectionCompact]}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionEyebrow}>EYE CARE SERVICES</Text>
          <Text style={[styles.sectionTitle, compact && styles.sectionTitleCompact]}>Care for the way you see the world.</Text>
          <Text style={styles.sectionDescription}>{clinicBrand.serviceDescription}</Text>
        </View>
        <View style={[styles.serviceGrid, compact && styles.serviceGridCompact]}>
          {eyeCareServices.map((service, index) => (
            <View key={service} style={styles.serviceCard}>
              <View style={styles.serviceNumber}><Text style={styles.serviceNumberText}>{String(index + 1).padStart(2, '0')}</Text></View>
              <Text style={styles.serviceName}>{service}</Text>
              <ArrowDownRight size={17} color={theme.color.green} />
            </View>
          ))}
        </View>
        <Text style={styles.procedureNote}>{procedureNote}</Text>
      </View>

      <View style={styles.doctorSection}>
        <View style={[styles.doctorSectionInner, compact && styles.doctorSectionInnerCompact]}>
          <View style={styles.doctorMonogram}><Eye size={44} color={theme.color.white} strokeWidth={1.3} /></View>
          <View style={[styles.doctorCopy, compact && styles.doctorCopyCompact]}>
            <Text style={styles.sectionEyebrow}>MEET YOUR OPHTHALMOLOGIST</Text>
            <Text style={[styles.doctorName, compact && styles.doctorNameCompact]}>{clinicBrand.doctorName}</Text>
            <Text style={styles.doctorRole}>{clinicBrand.doctorRole}</Text>
            <View style={styles.credentialList}>
              {clinicBrand.credentials.map((credential) => (
                <View key={credential} style={styles.credentialLine}>
                  <View style={styles.credentialDot} />
                  <Text style={styles.doctorCredential}>{credential}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.registration}>{clinicBrand.registration}</Text>
            <Text style={styles.doctorNote}>
              Focused on listening carefully, explaining options clearly and planning care around each patient&apos;s needs.
            </Text>
          </View>
        </View>
      </View>

      <View style={[styles.section, compact && styles.sectionCompact]}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionEyebrow}>VISIT US</Text>
          <Text style={[styles.sectionTitle, compact && styles.sectionTitleCompact]}>Two convenient locations in Goa.</Text>
          <Text style={styles.sectionDescription}>Clinic hours are based on the schedule supplied by the practice. Call if you need help choosing a location.</Text>
        </View>
        <View style={[styles.locationGrid, compact && styles.locationGridCompact]}>
          {clinicBrand.locations.map((location, index) => (
            <LocationCard key={location.id} index={index} compact={compact} />
          ))}
        </View>
      </View>

      <View style={[styles.bookingBanner, compact && styles.bookingBannerCompact]}>
        <View style={[styles.bookingBannerCopy, compact && styles.bookingBannerCopyCompact]}>
          <Text style={styles.bannerEyebrow}>YOUR VISIT STARTS HERE</Text>
          <Text style={[styles.bannerTitle, compact && styles.bannerTitleCompact]}>Make time for your eye health.</Text>
          <Text style={styles.bannerCopy}>Choose the clinic that works for you and request an appointment.</Text>
        </View>
        <AppButton variant="light" onPress={() => router.push('/book')}>
          Book your visit
        </AppButton>
      </View>
      <PageFooter />
    </ScrollView>
  );
}

export function DrTanviPublicContact() {
  const compact = useCompactLayout();
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageContent}>
      <Head>
        <title>Contact & locations | Dr. Tanvi&apos;s Eye Care</title>
        <meta name="description" content="Clinic addresses, contact numbers and visiting hours for Dr. Tanvi&apos;s Eye Care in Panaji and Healthway Hospital." />
      </Head>
      <PageHeader compact={compact} />
      <View style={[styles.contactHero, compact && styles.contactHeroCompact]}>
        <Text style={styles.sectionEyebrow}>CONTACT & LOCATIONS</Text>
        <Text style={[styles.sectionTitle, compact && styles.sectionTitleCompact]}>We look forward to welcoming you.</Text>
        <Text style={styles.sectionDescription}>Choose a clinic location, check its visiting hours and contact the team for assistance.</Text>
      </View>
      <View style={[styles.locationGrid, styles.contactLocationGrid, compact && styles.locationGridCompact]}>
        {clinicBrand.locations.map((location, index) => (
          <LocationCard key={location.id} index={index} compact={compact} />
        ))}
      </View>
      <View style={[styles.contactEmail, compact && styles.contactEmailCompact]}>
        <Mail size={19} color={theme.color.green} />
        <View>
          <Text style={styles.contactEmailLabel}>EMAIL</Text>
          <Pressable onPress={() => openExternalLink(`mailto:${clinicBrand.email}`)}>
            <Text style={styles.contactEmailValue}>{clinicBrand.email}</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.contactBooking}>
        <Text style={styles.bookingBannerCopy}>Need help booking a visit?</Text>
        <AppButton onPress={() => router.push('/book')}>Request an appointment</AppButton>
      </View>
      <PageFooter />
    </ScrollView>
  );
}

export function DrTanviPublicSeminar() {
  const compact = useCompactLayout();
  return (
    <View style={styles.page}>
      <PageHeader compact={compact} />
      <View style={[styles.contactHero, compact && styles.contactHeroCompact]}>
        <Text style={styles.sectionEyebrow}>CLINIC INFORMATION</Text>
        <Text style={[styles.sectionTitle, compact && styles.sectionTitleCompact]}>Questions before your eye-care visit?</Text>
        <Text style={styles.sectionDescription}>Contact the clinic for appointment help, current hours or information about available services.</Text>
        <View style={styles.seminarActions}>
          <AppButton onPress={() => router.push('/appointments')}>View locations & hours</AppButton>
          <Pressable onPress={() => openExternalLink(`tel:${clinicBrand.phone.replace(/[^\d+]/g, '')}`)} style={styles.textAction}>
            <Phone size={16} color={theme.color.green} />
            <Text style={styles.textActionText}>Call {clinicBrand.phone}</Text>
          </Pressable>
        </View>
      </View>
      <PageFooter />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.color.paper },
  pageContent: { flexGrow: 1 },
  header: { minHeight: 82, width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.color.paper },
  headerCompact: { minHeight: 70, paddingHorizontal: 18 },
  headerBrand: { textDecorationLine: 'none' },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoMark: { width: 43, height: 43, borderRadius: 22, borderWidth: 1, borderColor: theme.color.line, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.white },
  logoMarkInverse: { borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'rgba(255,255,255,0.08)' },
  logoPupil: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: theme.color.green },
  brandName: { color: theme.color.navy, fontSize: 13, fontWeight: '900', letterSpacing: 1.1 },
  brandCaption: { color: theme.color.green, fontSize: 9, fontWeight: '800', letterSpacing: 3.2, marginTop: 2 },
  inverseText: { color: theme.color.white },
  inverseCaption: { color: theme.color.mintDark },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  headerLink: { paddingVertical: 8 },
  headerLinkText: { color: theme.color.inkSoft, fontSize: 12, fontWeight: '700' },
  hero: { width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 52, paddingTop: 50, paddingBottom: 52, minHeight: 500, flexDirection: 'row', alignItems: 'center', gap: 36 },
  heroCompact: { paddingHorizontal: 20, paddingTop: 30, paddingBottom: 34, flexDirection: 'column', alignItems: 'stretch', gap: 15 },
  heroCopy: { flex: 1.1, gap: 16 },
  heroCopyCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  eyebrowPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 30, backgroundColor: theme.color.mint },
  eyebrowText: { color: theme.color.green, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  heroTitle: { color: theme.color.navy, fontFamily: 'Georgia', fontSize: 55, lineHeight: 62, letterSpacing: -1.6 },
  heroTitleCompact: { fontSize: 42, lineHeight: 48 },
  heroAccent: { color: theme.color.green },
  heroDescription: { maxWidth: 470, color: theme.color.inkSoft, fontSize: 16, lineHeight: 25 },
  heroActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 20, marginTop: 4 },
  heroActionsCompact: { alignItems: 'flex-start', flexDirection: 'column', gap: 12 },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 9 },
  textActionText: { color: theme.color.green, fontSize: 12, fontWeight: '800' },
  heroContact: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 11, marginTop: 5 },
  contactInline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  contactInlineText: { color: theme.color.inkSoft, fontSize: 11, fontWeight: '700' },
  contactDivider: { color: theme.color.muted },
  heroArt: { flex: 0.9, minHeight: 350, maxWidth: 460, width: '100%', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 34, backgroundColor: '#E8F2F6' },
  heroArtCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minHeight: 270, maxWidth: '100%', borderRadius: 25 },
  orbit: { position: 'absolute', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(18,55,97,0.12)' },
  orbitOuter: { width: 350, height: 350 },
  orbitInner: { width: 265, height: 265, borderColor: 'rgba(22,126,145,0.2)' },
  eyeDisc: { width: 225, height: 225, borderRadius: 112, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.white, borderWidth: 1, borderColor: theme.color.line, ...theme.shadow.card },
  eyeIris: { position: 'absolute', width: 37, height: 37, borderRadius: 19, backgroundColor: theme.color.green, alignItems: 'center', justifyContent: 'center' },
  eyePupil: { width: 14, height: 14, borderRadius: 7, backgroundColor: theme.color.navy },
  heroArtLabel: { position: 'absolute', bottom: 23, alignItems: 'center' },
  artLabelOverline: { color: theme.color.navy, fontSize: 10, fontWeight: '800', letterSpacing: 2 },
  artLabelMain: { color: theme.color.green, fontSize: 12, fontWeight: '900', letterSpacing: 4, marginTop: 3 },
  experienceBadge: { position: 'absolute', right: 24, top: 28, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: theme.color.white, ...theme.shadow.card },
  experienceNumber: { color: theme.color.green, fontFamily: 'Georgia', fontSize: 24 },
  experienceLabel: { color: theme.color.inkSoft, fontSize: 9, lineHeight: 13, fontWeight: '700' },
  credentialStrip: { width: '100%', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 46, paddingVertical: 22, backgroundColor: theme.color.white, borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.color.line },
  credentialStripCompact: { gap: 13, paddingHorizontal: 15, paddingVertical: 16 },
  credentialItem: { alignItems: 'center', gap: 3 },
  credentialValue: { color: theme.color.navy, fontSize: 14, fontWeight: '900', letterSpacing: 0.6 },
  credentialCaption: { color: theme.color.muted, fontSize: 9, fontWeight: '700', textAlign: 'center' },
  credentialDivider: { height: 34, width: 1, backgroundColor: theme.color.line },
  section: { width: '100%', maxWidth: 1150, alignSelf: 'center', paddingHorizontal: 36, paddingVertical: 74 },
  sectionCompact: { paddingHorizontal: 20, paddingVertical: 46 },
  sectionHeading: { maxWidth: 660, gap: 10, marginBottom: 28 },
  sectionEyebrow: { color: theme.color.green, fontSize: 10, fontWeight: '900', letterSpacing: 1.8 },
  sectionTitle: { color: theme.color.navy, fontFamily: 'Georgia', fontSize: 35, lineHeight: 42, letterSpacing: -0.5 },
  sectionTitleCompact: { fontSize: 28, lineHeight: 34 },
  sectionDescription: { maxWidth: 600, color: theme.color.inkSoft, fontSize: 14, lineHeight: 22 },
  serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  serviceGridCompact: { flexDirection: 'column', gap: 8 },
  serviceCard: { flexGrow: 1, flexBasis: 300, minHeight: 74, paddingHorizontal: 14, paddingVertical: 13, borderRadius: 15, borderWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.white, flexDirection: 'row', alignItems: 'center', gap: 13 },
  serviceNumber: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  serviceNumberText: { color: theme.color.green, fontSize: 10, fontWeight: '900' },
  serviceName: { flex: 1, color: theme.color.ink, fontSize: 13, fontWeight: '700', lineHeight: 19 },
  procedureNote: { color: theme.color.muted, fontSize: 11, lineHeight: 17, marginTop: 17 },
  doctorSection: { width: '100%', backgroundColor: theme.color.navy, paddingVertical: 54, paddingHorizontal: 36 },
  doctorSectionInner: { width: '100%', maxWidth: 1078, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 38 },
  doctorSectionInnerCompact: { flexDirection: 'column', alignItems: 'flex-start', gap: 20 },
  doctorMonogram: { width: 165, height: 165, borderRadius: 83, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', backgroundColor: 'rgba(255,255,255,0.07)', alignItems: 'center', justifyContent: 'center' },
  doctorCopy: { flex: 1, gap: 9 },
  doctorCopyCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  doctorName: { color: theme.color.white, fontFamily: 'Georgia', fontSize: 34, lineHeight: 41 },
  doctorNameCompact: { fontSize: 28, lineHeight: 34 },
  doctorRole: { color: theme.color.mintDark, fontSize: 13, fontWeight: '700' },
  credentialList: { gap: 6, marginTop: 7 },
  credentialLine: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  credentialDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#66C2CF' },
  doctorCredential: { color: theme.color.white, fontSize: 12, lineHeight: 18 },
  registration: { color: theme.color.mintDark, fontSize: 10, fontWeight: '800', letterSpacing: 0.7, marginTop: 3 },
  doctorNote: { maxWidth: 590, color: 'rgba(255,255,255,0.8)', fontSize: 12, lineHeight: 19, marginTop: 3 },
  locationGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 17 },
  locationGridCompact: { flexDirection: 'column', gap: 12 },
  locationCard: { flex: 1, flexBasis: 330, gap: 13, padding: 20 },
  locationCardCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', padding: 16 },
  locationTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  locationIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  locationTitleWrap: { flex: 1, gap: 2 },
  locationEyebrow: { color: theme.color.green, fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  locationName: { color: theme.color.navy, fontSize: 16, fontWeight: '800' },
  locationAddress: { minHeight: 40, color: theme.color.inkSoft, fontSize: 12, lineHeight: 19 },
  scheduleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.color.line },
  scheduleCopy: { flex: 1, gap: 3 },
  scheduleDays: { color: theme.color.ink, fontSize: 11, fontWeight: '800' },
  scheduleHours: { color: theme.color.inkSoft, fontSize: 11, lineHeight: 17 },
  locationActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  locationAction: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 3 },
  locationActionText: { color: theme.color.green, fontSize: 11, fontWeight: '800' },
  bookingBanner: { width: '100%', paddingHorizontal: 56, paddingVertical: 36, backgroundColor: theme.color.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 22 },
  bookingBannerCompact: { paddingHorizontal: 21, paddingVertical: 28, alignItems: 'flex-start', flexDirection: 'column' },
  bookingBannerCopy: { flex: 1, gap: 7 },
  bookingBannerCopyCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  bannerEyebrow: { color: theme.color.mintDark, fontSize: 9, fontWeight: '900', letterSpacing: 1.6 },
  bannerTitle: { color: theme.color.white, fontFamily: 'Georgia', fontSize: 27 },
  bannerTitleCompact: { fontSize: 24, lineHeight: 30 },
  bannerCopy: { color: 'rgba(255,255,255,0.8)', fontSize: 12, lineHeight: 18 },
  footer: { width: '100%', backgroundColor: theme.color.navy, paddingHorizontal: 36, paddingVertical: 27 },
  footerInner: { width: '100%', maxWidth: 1150, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 },
  footerCopy: { color: 'rgba(255,255,255,0.65)', fontSize: 10 },
  footerLinks: { flexDirection: 'row', gap: 16 },
  footerLink: { color: theme.color.white, fontSize: 10, fontWeight: '700' },
  contactHero: { width: '100%', maxWidth: 1150, alignSelf: 'center', paddingHorizontal: 36, paddingTop: 64, paddingBottom: 32, gap: 11 },
  contactHeroCompact: { paddingHorizontal: 20, paddingTop: 42, paddingBottom: 24 },
  contactLocationGrid: { maxWidth: 1150, alignSelf: 'center', width: '100%', paddingHorizontal: 36, paddingBottom: 22 },
  contactEmail: { width: '100%', maxWidth: 1078, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 23, paddingHorizontal: 36, borderTopWidth: 1, borderColor: theme.color.line },
  contactEmailCompact: { paddingHorizontal: 20 },
  contactEmailLabel: { color: theme.color.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  contactEmailValue: { color: theme.color.green, fontSize: 13, fontWeight: '700', textDecorationLine: 'none', marginTop: 3 },
  contactBooking: { alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 30 },
  seminarActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 18, marginTop: 14 },
});
