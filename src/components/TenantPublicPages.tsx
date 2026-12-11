import { Link, router, useLocalSearchParams } from 'expo-router';
import {
  Baby,
  CalendarDays,
  Clock3,
  Heart,
  HeartPulse,
  MapPin,
  Phone,
  ShieldPlus,
  Sparkles,
  Stethoscope,
} from 'lucide-react-native';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { AppButton, Card } from '@/components/ui';
import { theme } from '@/constants/theme';
import { apiGet, apiPost, isBackendConfigured } from '@/lib/api';
import {
  clinicDateToday,
  getClinicDays,
  getClinicHours,
  getPublicTenantContext,
  type PublicClinic,
  type PublicTenantContext,
} from '@/lib/public-tenant';

type PublicSlot = {
  appointment_at: string;
  start: string;
  end: string;
  available: number;
  blocked: boolean;
};

type PageState = {
  context: PublicTenantContext;
  bookingReady: boolean;
  error: string | null;
  loading: boolean;
};

const clinicAddress = 'Office 10, Third Floor, Buildmore Business Park, Ximer, near Navtara, Khorlim, Mapusa, Goa 403507';
const clinicPhone = '+91 98344 60085';
const clinicMapUrl = 'https://www.google.com/maps/search/?api=1&query=Vatsalya+Mother+and+Child+Care+Clinic+Mapusa+Goa';

const weeklyHours = [
  { day: 'Monday', hours: '9:30 am–12:30 pm · 4:30–7:00 pm' },
  { day: 'Tuesday', hours: '10:00 am–12:30 pm · 4:30–7:00 pm' },
  { day: 'Wednesday', hours: '9:30 am–12:30 pm · 4:30–7:00 pm' },
  { day: 'Thursday', hours: '9:30 am–12:30 pm · 4:30–7:00 pm' },
  { day: 'Friday', hours: '9:30 am–12:30 pm · 4:30–7:00 pm' },
  { day: 'Saturday', hours: '10:00 am–12:30 pm · 5:00–7:00 pm' },
];

const defaultClinic: PublicClinic = {
  id: 'vatsalya-mapusa',
  slug: 'vatsalya-mapusa',
  name: 'Vatsalya Mother and Child Care Clinic',
  address: clinicAddress,
  phone: clinicPhone,
  map_url: clinicMapUrl,
  schedules: weeklyHours.flatMap((entry, index) => {
    const day = index + 1;
    const morningOpen = index === 1 || index === 5 ? '10:00' : '09:30';
    const afternoonOpen = index === 5 ? '17:00' : '16:30';
    return [
      { day_of_week: day, opens_at: morningOpen, closes_at: '12:30', is_active: true },
      { day_of_week: day, opens_at: afternoonOpen, closes_at: '19:00', is_active: true },
    ];
  }),
};

const defaultContext: PublicTenantContext = {
  tenant: { id: 'vatsalya-clinic', slug: 'vatsalya', name: 'Vatsalya Mother and Child Care Clinic' },
  clinics: [defaultClinic],
};

async function openClinicLink(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Link unavailable', 'This clinic link could not be opened on your device.');
  }
}

function useCompactLayout() {
  const { width } = useWindowDimensions();
  const compactWeb = useSyncExternalStore(
    subscribeToViewport,
    getCompactViewport,
    getServerCompactViewport,
  );
  return Platform.OS === 'web' ? compactWeb : width < 760;
}

function subscribeToViewport(onChange: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

function getCompactViewport() {
  return typeof window !== 'undefined' && window.innerWidth < 760;
}

function getServerCompactViewport() {
  return false;
}

function subscribeToClinicDate() {
  return () => {};
}

function getServerClinicDate() {
  return '';
}

function usePublicTenant() {
  const [state, setState] = useState<PageState>({
    context: defaultContext,
    bookingReady: false,
    error: null,
    loading: false,
  });

  useEffect(() => {
    let active = true;
    if (!isBackendConfigured) return () => { active = false; };
    const timer = setTimeout(() => {
      if (active) setState((current) => ({ ...current, loading: true }));
    }, 0);
    void getPublicTenantContext()
      .then((context) => {
        if (!active) return;
        if (context.tenant) {
          setState({ context, bookingReady: true, error: null, loading: false });
        } else {
          setState({
            context: defaultContext,
            bookingReady: false,
            error: null,
            loading: false,
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setState({
            context: defaultContext,
            bookingReady: false,
            error: error instanceof Error ? error.message : 'Clinic information could not be refreshed.',
            loading: false,
          });
        }
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  return state;
}

function ClinicMark({ inverse = false, compact = false }: { inverse?: boolean; compact?: boolean }) {
  return (
    <View style={[styles.mark, inverse && styles.markInverse, compact && styles.markCompact]}>
      <HeartPulse size={compact ? 18 : 22} color={inverse ? theme.color.white : theme.color.green} strokeWidth={1.8} />
      <View style={[styles.markDot, compact && styles.markDotCompact]} />
    </View>
  );
}

function BrandLockup({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <View style={[styles.brandLockup, compact && styles.brandLockupCompact]}>
      <ClinicMark inverse={light} compact={compact} />
      <View style={styles.brandTextWrap}>
        <Text style={[styles.brand, light && styles.brandLight, compact && styles.brandCompact]}>Vatsalya</Text>
        <Text style={[styles.brandCaption, light && styles.brandCaptionLight, compact && styles.brandCaptionCompact]}>
          MOTHER & CHILD CARE
        </Text>
      </View>
    </View>
  );
}

function LoadingPanel({ message }: { message: string }) {
  return (
    <View style={styles.centered}>
      <ActivityIndicator color={theme.color.green} />
      <Text style={styles.muted}>{message}</Text>
    </View>
  );
}

function SectionHeading({ eyebrow, title, copy, light = false }: {
  eyebrow: string;
  title: string;
  copy?: string;
  light?: boolean;
}) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={[styles.eyebrow, light && styles.eyebrowLight]}>{eyebrow}</Text>
      <Text style={[styles.sectionTitle, light && styles.textLight]}>{title}</Text>
      {copy ? <Text style={[styles.body, light && styles.bodyLight]}>{copy}</Text> : null}
    </View>
  );
}

function HomeHeader({ compact }: { compact: boolean }) {
  return (
    <View style={[styles.header, styles.container, compact && styles.headerCompact]}>
      <BrandLockup compact={compact} />
      <View style={styles.headerActions}>
        {!compact ? (
          <>
            <Link href="/contact" style={styles.headerLink}>Visit us</Link>
            <Link href="/login" style={styles.headerLink}>Clinic team</Link>
          </>
        ) : null}
        <AppButton compact onPress={() => router.push('/book')}>Book a visit</AppButton>
      </View>
    </View>
  );
}

export function TenantPublicHome() {
  const compact = useCompactLayout();
  const { loading } = usePublicTenant();

  if (loading) return <LoadingPanel message="Opening the Vatsalya clinic website…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.homeContent}>
      <View style={styles.topAccent} />
      <HomeHeader compact={compact} />

      <View style={[styles.hero, styles.container, compact && styles.heroCompact]}>
        <View style={styles.heroCopy}>
          <View style={styles.welcomePill}>
            <Sparkles size={14} color={theme.color.coral} />
            <Text style={styles.welcomeText}>WOMEN · NEWBORNS · GROWING FAMILIES</Text>
          </View>
          <Text style={[styles.heroTitle, compact && styles.heroTitleCompact]}>
            Care for the moments that matter most.
          </Text>
          <Text style={styles.heroBody}>
            A warm, thoughtful place for women’s health, little beginnings and every milestone in between.
          </Text>
          <View style={[styles.heroActions, compact && styles.heroActionsCompact]}>
            <AppButton onPress={() => router.push('/book')} icon={<CalendarDays size={16} color={theme.color.white} />}>
              Book an appointment
            </AppButton>
            <Pressable onPress={() => void openClinicLink(`tel:${clinicPhone.replace(/[^\d+]/g, '')}`)} style={styles.callLink}>
              <Phone size={17} color={theme.color.green} />
              <Text style={styles.callLinkText}>Call the clinic</Text>
            </Pressable>
          </View>
          <View style={styles.heroLocation}>
            <MapPin size={15} color={theme.color.coral} />
            <Text style={styles.heroLocationText}>Mapusa, Goa · A little care, close to home</Text>
          </View>
        </View>

        <View style={[styles.heroPhotoWrap, compact && styles.heroPhotoWrapCompact]}>
          <Image
            accessibilityLabel="The Vatsalya clinic care team in their Mapusa clinic"
            source={require('../../assets/vatsalya-care-team.jpg')}
            resizeMode="cover"
            style={styles.heroPhoto}
          />
          <View style={styles.photoBadge}>
            <Heart size={15} color={theme.color.coral} fill={theme.color.coral} />
            <Text style={styles.photoBadgeText}>Here for every new beginning</Text>
          </View>
        </View>
      </View>

      <View style={[styles.trustStrip, styles.container, compact && styles.trustStripCompact]}>
        <View style={styles.trustItem}>
          <Baby size={19} color={theme.color.green} />
          <Text style={styles.trustText}>Mother & baby care</Text>
        </View>
        <View style={styles.trustDivider} />
        <View style={styles.trustItem}>
          <HeartPulse size={19} color={theme.color.coral} />
          <Text style={styles.trustText}>Women’s health</Text>
        </View>
        <View style={styles.trustDivider} />
        <View style={styles.trustItem}>
          <ShieldPlus size={19} color={theme.color.gold} />
          <Text style={styles.trustText}>Thoughtful, trusted care</Text>
        </View>
      </View>

      <View style={[styles.section, styles.container, compact && styles.sectionCompact]}>
        <SectionHeading
          eyebrow="CARE WITH HEART"
          title="A reassuring hand through every chapter."
          copy="From the first questions of pregnancy to a baby’s first check-up, our clinic brings women’s and children’s care together under one welcoming roof."
        />
        <View style={[styles.serviceGrid, compact && styles.serviceGridCompact]}>
          <CareCard icon="heart" title="Women’s health" copy="Support for women’s health, pregnancy and important life stages." />
          <CareCard icon="baby" title="Paediatrics & newborn care" copy="Gentle care for little ones, from newborn days through childhood." />
          <CareCard icon="shield" title="Vaccination guidance" copy="A calm, caring environment for childhood immunisation visits." />
          <CareCard icon="sparkles" title="Lactation support" copy="Practical, compassionate support for feeding and early parenthood." />
        </View>
      </View>

      <View style={[styles.doctorsSection, compact && styles.doctorsSectionCompact]}>
        <View style={[styles.doctorsInner, styles.container]}>
          <SectionHeading
            eyebrow="MEET YOUR CARE TEAM"
            title="Experienced care. A personal touch."
            copy="A collaborative clinic for women, babies and families in Mapusa."
            light
          />
          <View style={[styles.doctorGrid, compact && styles.doctorGridCompact]}>
            <DoctorCard
              name="Dr. Vishakha Kerkar"
              specialty="Paediatrics & Neonatology"
              credentials="MBBS, DCH"
              note="Care for newborns, children and the families who love them."
              compact={compact}
            />
            <DoctorCard
              name="Dr. Dattaram Gawas"
              specialty="Obstetrics & Gynaecology"
              credentials="Women’s health and maternity care"
              note="A familiar, supportive presence through women’s health and pregnancy care."
              compact={compact}
            />
          </View>
          <Text style={styles.teamCaption}>Your care team at Vatsalya Mother and Child Care Clinic, Mapusa.</Text>
        </View>
      </View>

      <View style={[styles.section, styles.container, compact && styles.sectionCompact]}>
        <View style={[styles.clinicStory, compact && styles.clinicStoryCompact]}>
          <View style={[styles.storyPhotoWrap, compact && styles.storyPhotoWrapCompact]}>
            <Image
              accessibilityLabel="A welcoming room for children at Vatsalya Clinic"
              source={require('../../assets/vatsalya-clinic-room.jpg')}
              resizeMode="cover"
              style={styles.storyPhoto}
            />
          </View>
          <View style={styles.storyCopy}>
            <Text style={styles.eyebrow}>A PLACE TO FEEL AT EASE</Text>
            <Text style={styles.storyTitle}>A little more comfort, at every visit.</Text>
            <Text style={styles.body}>
              From a friendly hello at reception to a welcoming space for little ones, we want every family to feel cared for from the moment they arrive.
            </Text>
            <Pressable onPress={() => void openClinicLink(clinicMapUrl)} style={styles.textAction}>
              <MapPin size={16} color={theme.color.green} />
              <Text style={styles.textActionLabel}>Find us in Mapusa</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <View style={[styles.hoursSection, compact && styles.hoursSectionCompact]}>
        <View style={[styles.hoursInner, styles.container, compact && styles.hoursInnerCompact]}>
          <View style={styles.hoursIntro}>
            <Text style={[styles.eyebrow, styles.eyebrowLight]}>PLAN YOUR VISIT</Text>
            <Text style={[styles.sectionTitle, styles.textLight]}>We’ll be glad to see you.</Text>
            <Text style={[styles.body, styles.bodyLight]}>Appointments are recommended. Please call if you need help choosing a time.</Text>
            <Pressable onPress={() => void openClinicLink(`tel:${clinicPhone.replace(/[^\d+]/g, '')}`)} style={styles.hoursPhone}>
              <Phone size={16} color={theme.color.white} />
              <Text style={styles.hoursPhoneText}>{clinicPhone}</Text>
            </Pressable>
          </View>
          <View style={[styles.hoursCard, compact && styles.hoursCardCompact]}>
            <View style={styles.hoursCardTitle}>
              <Clock3 size={18} color={theme.color.green} />
              <Text style={styles.hoursTitle}>Clinic hours</Text>
            </View>
            {weeklyHours.map((entry) => (
              <View key={entry.day} style={styles.hoursRow}>
                <Text style={styles.hoursDay}>{entry.day}</Text>
                <Text style={styles.hoursValue}>{entry.hours}</Text>
              </View>
            ))}
            <View style={styles.hoursRow}>
              <Text style={styles.hoursDay}>Sunday</Text>
              <Text style={styles.hoursClosed}>Closed</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={[styles.contactSection, styles.container, compact && styles.contactSectionCompact]}>
        <View style={styles.contactCopy}>
          <Text style={styles.eyebrow}>WE’RE EASY TO FIND</Text>
          <Text style={styles.contactTitle}>A caring clinic, right here in Mapusa.</Text>
        </View>
        <View style={[styles.contactDetails, compact && styles.contactDetailsCompact]}>
          <MapPin size={18} color={theme.color.coral} />
          <Text style={styles.contactAddress}>{clinicAddress}</Text>
          <Pressable onPress={() => void openClinicLink(clinicMapUrl)} accessibilityRole="link">
            <Text style={styles.directions}>Get directions</Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.footer, compact && styles.footerCompact]}>
        <View style={[styles.footerInner, styles.container, compact && styles.footerInnerCompact]}>
          <View>
            <BrandLockup light />
            <Text style={styles.footerTagline}>Care for women, babies and growing families.</Text>
          </View>
          <View style={styles.footerLinks}>
            <Link href="/contact" style={styles.footerLink}>Contact</Link>
            <Link href="/book" style={styles.footerLink}>Appointments</Link>
            <Link href="/login" style={styles.footerLink}>Clinic team sign in</Link>
          </View>
          <Text style={styles.footerCopyright}>© {new Date().getFullYear()} Vatsalya Mother and Child Care Clinic · Mapusa, Goa</Text>
        </View>
      </View>
    </ScrollView>
  );
}

function CareCard({ icon, title, copy }: { icon: 'heart' | 'baby' | 'shield' | 'sparkles'; title: string; copy: string }) {
  const Icon = icon === 'heart' ? HeartPulse : icon === 'baby' ? Baby : icon === 'shield' ? ShieldPlus : Sparkles;
  const tone = icon === 'heart' || icon === 'sparkles' ? theme.color.coral : theme.color.green;
  return (
    <View style={styles.serviceCard}>
      <View style={[styles.serviceIcon, { backgroundColor: icon === 'heart' || icon === 'sparkles' ? theme.color.coralSoft : theme.color.mint }]}>
        <Icon size={20} color={tone} strokeWidth={1.8} />
      </View>
      <Text style={styles.serviceTitle}>{title}</Text>
      <Text style={styles.serviceCopy}>{copy}</Text>
    </View>
  );
}

function DoctorCard({ name, specialty, credentials, note, compact }: {
  name: string;
  specialty: string;
  credentials: string;
  note: string;
  compact: boolean;
}) {
  return (
    <View style={[styles.doctorCard, compact && styles.doctorCardCompact]}>
      <View style={styles.doctorMark}><Stethoscope size={21} color={theme.color.white} /></View>
      <Text style={styles.doctorName}>{name}</Text>
      <Text style={styles.doctorSpecialty}>{specialty}</Text>
      <Text style={styles.doctorCredentials}>{credentials}</Text>
      <View style={styles.doctorRule} />
      <Text style={styles.doctorNote}>{note}</Text>
    </View>
  );
}

export function TenantPublicContact() {
  const compact = useCompactLayout();
  const { context } = usePublicTenant();
  const clinic = context.clinics[0] ?? defaultClinic;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.homeContent}>
      <HomeHeader compact={compact} />
      <View style={[styles.contactPage, styles.container, compact && styles.contactPageCompact]}>
        <SectionHeading
          eyebrow="COME SAY HELLO"
          title="We’re here for your family."
          copy="Appointments are recommended. Call us or get directions to the clinic in Mapusa."
        />
        <Card style={styles.contactCard}>
          <View style={styles.contactCardRow}>
            <View style={styles.contactIcon}><MapPin size={20} color={theme.color.green} /></View>
            <View style={styles.contactCardCopy}>
              <Text style={styles.contactCardTitle}>Find the clinic</Text>
              <Text style={styles.body}>{clinic.address || clinicAddress}</Text>
              <Pressable onPress={() => void openClinicLink(clinic.map_url || clinicMapUrl)} accessibilityRole="link">
                <Text style={styles.directions}>Open directions</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.contactCardRow}>
            <View style={styles.contactIcon}><Phone size={20} color={theme.color.coral} /></View>
            <View style={styles.contactCardCopy}>
              <Text style={styles.contactCardTitle}>Speak with our team</Text>
              <Pressable onPress={() => void openClinicLink(`tel:${clinicPhone.replace(/[^\d+]/g, '')}`)} accessibilityRole="link">
                <Text style={styles.directions}>{clinic.phone || clinicPhone}</Text>
              </Pressable>
              <Text style={styles.body}>Appointments are recommended.</Text>
            </View>
          </View>
          <View style={styles.contactCardRow}>
            <View style={styles.contactIcon}><Clock3 size={20} color={theme.color.gold} /></View>
            <View style={styles.contactCardCopy}>
              <Text style={styles.contactCardTitle}>Clinic hours</Text>
              {weeklyHours.map((entry) => (
                <View key={entry.day} style={styles.contactHoursRow}>
                  <Text style={styles.hoursDay}>{entry.day}</Text>
                  <Text style={styles.hoursValue}>{entry.hours}</Text>
                </View>
              ))}
              <View style={styles.contactHoursRow}>
                <Text style={styles.hoursDay}>Sunday</Text>
                <Text style={styles.hoursClosed}>Closed</Text>
              </View>
            </View>
          </View>
        </Card>
        <AppButton onPress={() => router.push('/book')} icon={<CalendarDays size={16} color={theme.color.white} />}>
          Book an appointment
        </AppButton>
      </View>
      <Footer compact={compact} />
    </ScrollView>
  );
}

function Footer({ compact }: { compact: boolean }) {
  return (
    <View style={[styles.footer, compact && styles.footerCompact]}>
      <View style={[styles.footerInner, styles.container, compact && styles.footerInnerCompact]}>
        <BrandLockup light />
        <Text style={styles.footerCopyright}>Vatsalya Mother and Child Care Clinic · Mapusa, Goa</Text>
      </View>
    </View>
  );
}

export function TenantPublicSeminar() {
  const compact = useCompactLayout();
  return (
    <View style={styles.page}>
      <HomeHeader compact={compact} />
      <View style={styles.unavailable}>
        <Text style={styles.eyebrow}>CLINIC UPDATES</Text>
        <Text style={styles.sectionTitle}>Ask us about upcoming classes and events.</Text>
        <Text style={styles.body}>Please call the clinic for information about vaccination days, parenting sessions or other events.</Text>
        <AppButton onPress={() => void openClinicLink(`tel:${clinicPhone.replace(/[^\d+]/g, '')}`)}>
          Call {clinicPhone}
        </AppButton>
        <Link href="/" style={styles.headerLink}>Back to Vatsalya home</Link>
      </View>
    </View>
  );
}

export function TenantPublicBooking() {
  const compact = useCompactLayout();
  const params = useLocalSearchParams<{ clinic?: string }>();
  const { context, bookingReady, error, loading } = usePublicTenant();
  const [clinicSlug, setClinicSlug] = useState(
    typeof params.clinic === 'string' ? params.clinic : '',
  );
  const today = useSyncExternalStore(subscribeToClinicDate, clinicDateToday, getServerClinicDate);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const date = selectedDate ?? today;
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<PublicSlot | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [service, setService] = useState<'OPD' | 'ENDOSCOPY' | 'MINOR_S1' | 'MAJOR_S2'>('OPD');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const clinics = context.clinics.length > 0 ? context.clinics : [defaultClinic];
  const clinic = clinics.find((item) => item.slug === clinicSlug) ?? clinics[0] ?? null;

  const loadSlots = async () => {
    if (!bookingReady) {
      setSlotsError('Online booking is being connected. Please call the clinic to arrange your visit.');
      return;
    }
    if (!clinic || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setSlotsError('Choose a clinic and a valid date (YYYY-MM-DD).');
      return;
    }
    setSlotsLoading(true);
    setSlotsError(null);
    setSlots([]);
    setSelectedSlot(null);
    try {
      const response = await apiGet<{ slots: PublicSlot[] }>('public-appointment-slots', {
        clinic: clinic.slug,
        date,
      });
      setSlots(response.slots);
      if (response.slots.length === 0) setSlotsError('No appointment times are available on this date.');
    } catch (loadError) {
      setSlotsError(loadError instanceof Error ? loadError.message : 'Appointment times could not be loaded.');
    } finally {
      setSlotsLoading(false);
    }
  };

  const submitBooking = async () => {
    if (!bookingReady) {
      setFormError('Online booking is not connected yet. Please call the clinic to arrange your visit.');
      return;
    }
    if (!clinic || !selectedSlot) {
      setFormError('Choose an available appointment time.');
      return;
    }
    if (name.trim().length < 2 || phone.trim().length < 8) {
      setFormError('Enter the patient’s name and a valid mobile number.');
      return;
    }
    if (!consent) {
      setFormError('Please confirm the privacy notice before submitting a booking.');
      return;
    }

    setBusy(true);
    setFormError(null);
    setMessage(null);
    try {
      const result = await apiPost<{ id: string }>('public-appointment-booking', {
        clinic_slug: clinic.slug,
        service_type: service,
        appointment_at: new Date(`${selectedSlot.appointment_at.replace(' ', 'T')}Z`).toISOString(),
        patient_name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        relationship: 'self',
        consent,
      });
      setMessage(`Your appointment is confirmed. Reference: ${result.id.slice(0, 8).toUpperCase()}`);
      setSelectedSlot(null);
      await loadSlots();
    } catch (bookingError) {
      setFormError(bookingError instanceof Error ? bookingError.message : 'The appointment could not be booked.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingPanel message="Checking appointment availability…" />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.bookingContent}>
      <HomeHeader compact={compact} />
      <View style={[styles.bookingLayout, styles.container, compact && styles.bookingLayoutCompact]}>
        <View style={styles.bookingColumn}>
          <Text style={styles.eyebrow}>A TIME THAT WORKS FOR YOU</Text>
          <Text style={styles.bookingTitle}>Book an appointment</Text>
          <Text style={styles.body}>Choose a visit time and leave your contact details. Our team looks forward to welcoming you.</Text>
          {!bookingReady ? (
            <View style={styles.bookingNotice}>
              <Phone size={17} color={theme.color.green} />
              <Text style={styles.bookingNoticeText}>
                Online booking is being connected. Call {clinicPhone} and our reception team will help you find a time.
              </Text>
            </View>
          ) : null}
          {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
          {message ? <Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text> : null}
          {formError ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{formError}</Text> : null}

          {clinics.length > 1 ? (
            <>
              <Text style={styles.label}>Clinic location</Text>
              <View style={styles.choiceList}>
                {clinics.map((item) => (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: clinic?.slug === item.slug }}
                    key={item.id}
                    onPress={() => { setClinicSlug(item.slug); setSlots([]); setSelectedSlot(null); }}
                    style={[styles.choice, clinic?.slug === item.slug && styles.choiceActive]}
                  >
                    <Text style={[styles.choiceTitle, clinic?.slug === item.slug && styles.choiceTitleActive]}>{item.name}</Text>
                    <Text style={[styles.choiceDetail, clinic?.slug === item.slug && styles.choiceDetailActive]}>{item.address}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          <Text style={styles.label}>Appointment date (clinic local time)</Text>
          <TextInput
            accessibilityLabel="Appointment date in YYYY-MM-DD format"
            autoCapitalize="none"
            onChangeText={(value) => { setSelectedDate(value); setSlots([]); setSelectedSlot(null); }}
            placeholder="YYYY-MM-DD"
            style={styles.input}
            value={date}
          />
          <AppButton onPress={() => void loadSlots()} disabled={!bookingReady || slotsLoading || !clinic}>
            {slotsLoading ? 'Checking availability…' : 'Check available times'}
          </AppButton>
          {slotsError ? <Text style={styles.error}>{slotsError}</Text> : null}
          {slots.length > 0 ? (
            <View style={styles.slotGrid}>
              {slots.map((slot) => (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selectedSlot?.appointment_at === slot.appointment_at, disabled: slot.blocked || slot.available === 0 }}
                  disabled={slot.blocked || slot.available === 0}
                  key={slot.appointment_at}
                  onPress={() => setSelectedSlot(slot)}
                  style={[
                    styles.slot,
                    selectedSlot?.appointment_at === slot.appointment_at && styles.slotActive,
                    (slot.blocked || slot.available === 0) && styles.slotUnavailable,
                  ]}
                >
                  <Text style={[styles.slotText, selectedSlot?.appointment_at === slot.appointment_at && styles.slotTextActive]}>
                    {slot.start}–{slot.end}{slot.available === 0 ? ' · Full' : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Text style={styles.label}>Appointment type</Text>
          <View style={styles.serviceChoices}>
            {([
              ['OPD', 'Consultation'],
              ['ENDOSCOPY', 'Endoscopy'],
              ['MINOR_S1', 'Minor procedure'],
              ['MAJOR_S2', 'Major procedure'],
            ] as const).map(([value, label]) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: service === value }}
                key={value}
                onPress={() => setService(value)}
                style={[styles.serviceChoice, service === value && styles.serviceChoiceActive]}
              >
                <Text style={[styles.serviceChoiceText, service === value && styles.serviceChoiceTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Patient contact details</Text>
          <TextInput autoComplete="name" onChangeText={setName} placeholder="Patient’s full name" style={styles.input} value={name} />
          <TextInput autoComplete="tel" keyboardType="phone-pad" onChangeText={setPhone} placeholder="Mobile number" style={styles.input} value={phone} />
          <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="Email (optional)" style={styles.input} value={email} />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent }}
            onPress={() => setConsent((checked) => !checked)}
            style={styles.consentRow}
          >
            <View style={[styles.checkbox, consent && styles.checkboxChecked]}>
              {consent ? <Text style={styles.checkboxMark}>✓</Text> : null}
            </View>
            <Text style={styles.consentText}>
              I agree that Vatsalya Clinic may use these details to arrange and manage this appointment.
            </Text>
          </Pressable>
          <AppButton onPress={() => void submitBooking()} disabled={!bookingReady || busy || slotsLoading || !selectedSlot}>
            {busy ? 'Booking…' : 'Confirm appointment'}
          </AppButton>
          <Text style={styles.small}>
            Please do not include symptoms or medical details here. For urgent concerns, contact local emergency services.
          </Text>
        </View>
        {clinic ? (
          <Card style={styles.summaryCard}>
            <ClinicMark />
            <Text style={styles.eyebrow}>YOUR MAPUSA CLINIC</Text>
            <Text style={styles.clinicName}>{clinic.name}</Text>
            <Text style={styles.body}>{clinic.address || clinicAddress}</Text>
            <Text style={styles.schedule}>{getClinicDays(clinic).join(' · ')}</Text>
            <Text style={styles.body}>{getClinicHours(clinic)}</Text>
            <Pressable onPress={() => void openClinicLink(`tel:${clinicPhone.replace(/[^\d+]/g, '')}`)} style={styles.textAction}>
              <Phone size={16} color={theme.color.green} />
              <Text style={styles.textActionLabel}>{clinic.phone || clinicPhone}</Text>
            </Pressable>
          </Card>
        ) : null}
      </View>
      <Footer compact={compact} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.color.paper },
  homeContent: { paddingBottom: 0 },
  bookingContent: { paddingBottom: 0 },
  centered: { flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28, backgroundColor: theme.color.paper },
  container: { width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 26 },
  topAccent: { height: 5, backgroundColor: theme.color.coral },
  header: { minHeight: 94, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  headerCompact: { minHeight: 78, paddingHorizontal: 18 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  headerLink: { color: theme.color.ink, fontSize: 13, fontWeight: '700', paddingVertical: 8 },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandLockupCompact: { gap: 7 },
  mark: { width: 43, height: 43, borderRadius: 22, borderWidth: 1.5, borderColor: theme.color.green, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.white },
  markCompact: { width: 36, height: 36, borderRadius: 18 },
  markInverse: { borderColor: 'rgba(255,255,255,0.65)', backgroundColor: 'rgba(255,255,255,0.12)' },
  markDot: { position: 'absolute', top: 5, right: 4, width: 8, height: 8, borderRadius: 5, backgroundColor: theme.color.coral },
  markDotCompact: { top: 4, right: 3, width: 7, height: 7 },
  brandTextWrap: { gap: 1 },
  brand: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 19, fontWeight: '700', letterSpacing: 0.1 },
  brandCompact: { fontSize: 16 },
  brandLight: { color: theme.color.white },
  brandCaption: { color: theme.color.green, fontSize: 8, fontWeight: '800', letterSpacing: 1.2 },
  brandCaptionCompact: { fontSize: 7, letterSpacing: 0.7 },
  brandCaptionLight: { color: theme.color.mintDark },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 36, paddingTop: 32, paddingBottom: 46 },
  heroCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 26, paddingTop: 28, paddingBottom: 26, paddingHorizontal: 20 },
  heroCopy: { flex: 1, minWidth: 0, gap: 19, paddingVertical: 10 },
  welcomePill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 30, backgroundColor: theme.color.coralSoft },
  welcomeText: { color: theme.color.coral, fontSize: 9, fontWeight: '900', letterSpacing: 0.9 },
  heroTitle: { maxWidth: 570, color: theme.color.ink, fontFamily: 'Georgia', fontSize: 55, lineHeight: 63, fontWeight: '500', letterSpacing: -1.3 },
  heroTitleCompact: { fontSize: 39, lineHeight: 47, letterSpacing: -0.8 },
  heroBody: { maxWidth: 480, color: theme.color.inkSoft, fontSize: 16, lineHeight: 26 },
  heroActions: { flexDirection: 'row', alignItems: 'center', gap: 20, flexWrap: 'wrap' },
  heroActionsCompact: { alignItems: 'flex-start', flexDirection: 'column', gap: 9 },
  callLink: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10 },
  callLinkText: { color: theme.color.green, fontSize: 13, fontWeight: '800' },
  heroLocation: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  heroLocationText: { color: theme.color.muted, fontSize: 11, fontWeight: '600' },
  heroPhotoWrap: { position: 'relative', flex: 1, minHeight: 438, maxWidth: 510, borderRadius: 30, overflow: 'hidden', backgroundColor: theme.color.mint },
  heroPhotoWrapCompact: { flex: 0, minHeight: 320, maxWidth: 640, width: '100%', alignSelf: 'center', borderRadius: 22 },
  heroPhoto: { width: '100%', height: '100%', minHeight: 320 },
  photoBadge: { position: 'absolute', left: 18, right: 18, bottom: 18, minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 15, borderRadius: 15, backgroundColor: 'rgba(255, 253, 248, 0.96)' },
  photoBadgeText: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 15, fontWeight: '700' },
  trustStrip: { minHeight: 78, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 16, borderTopWidth: 1, borderTopColor: theme.color.line, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  trustStripCompact: { minHeight: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 13, paddingTop: 20, paddingBottom: 20 },
  trustItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  trustText: { color: theme.color.inkSoft, fontSize: 12, fontWeight: '700' },
  trustDivider: { width: 1, height: 25, backgroundColor: theme.color.line },
  section: { paddingTop: 86, paddingBottom: 86, gap: 29 },
  sectionCompact: { paddingTop: 60, paddingBottom: 58, paddingHorizontal: 20, gap: 24 },
  sectionHeading: { maxWidth: 650, gap: 12 },
  eyebrow: { color: theme.color.coral, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  eyebrowLight: { color: '#E7B0C7' },
  sectionTitle: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 38, lineHeight: 46, fontWeight: '500', letterSpacing: -0.5 },
  textLight: { color: theme.color.white },
  body: { color: theme.color.inkSoft, fontSize: 14, lineHeight: 23 },
  bodyLight: { color: 'rgba(255,255,255,0.78)' },
  serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 15 },
  serviceGridCompact: { flexDirection: 'column', gap: 11 },
  serviceCard: { flex: 1, minWidth: 235, gap: 10, padding: 21, borderRadius: 18, borderWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.white },
  serviceIcon: { width: 43, height: 43, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  serviceTitle: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 18, fontWeight: '700' },
  serviceCopy: { color: theme.color.muted, fontSize: 12, lineHeight: 20 },
  doctorsSection: { paddingTop: 72, paddingBottom: 70, backgroundColor: theme.color.ink },
  doctorsSectionCompact: { paddingTop: 57, paddingBottom: 50 },
  doctorsInner: { gap: 27 },
  doctorGrid: { flexDirection: 'row', gap: 16 },
  doctorGridCompact: { flexDirection: 'column' },
  doctorCard: { flex: 1, minWidth: 0, padding: 23, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'rgba(255,255,255,0.07)' },
  doctorCardCompact: { padding: 19 },
  doctorMark: { width: 43, height: 43, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.13)', marginBottom: 19 },
  doctorName: { color: theme.color.white, fontFamily: 'Georgia', fontSize: 23, lineHeight: 29, fontWeight: '700' },
  doctorSpecialty: { color: '#E7B0C7', fontSize: 12, fontWeight: '800', marginTop: 8 },
  doctorCredentials: { color: 'rgba(255,255,255,0.72)', fontSize: 11, marginTop: 6 },
  doctorRule: { height: 1, backgroundColor: 'rgba(255,255,255,0.19)', marginVertical: 15 },
  doctorNote: { color: 'rgba(255,255,255,0.82)', fontSize: 12, lineHeight: 20 },
  teamCaption: { color: 'rgba(255,255,255,0.62)', fontSize: 10 },
  clinicStory: { flexDirection: 'row', alignItems: 'center', gap: 38 },
  clinicStoryCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 25 },
  storyPhotoWrap: { flex: 1, minHeight: 360, borderRadius: 25, overflow: 'hidden', backgroundColor: theme.color.mint },
  storyPhotoWrapCompact: { flex: 0, minHeight: 260 },
  storyPhoto: { width: '100%', height: '100%', minHeight: 260 },
  storyCopy: { flex: 1, gap: 15 },
  storyTitle: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 34, lineHeight: 42, fontWeight: '500' },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingTop: 6 },
  textActionLabel: { color: theme.color.green, fontSize: 12, fontWeight: '800' },
  hoursSection: { paddingTop: 66, paddingBottom: 66, backgroundColor: theme.color.green },
  hoursSectionCompact: { paddingTop: 52, paddingBottom: 52 },
  hoursInner: { flexDirection: 'row', alignItems: 'center', gap: 48 },
  hoursInnerCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 28 },
  hoursIntro: { flex: 1, gap: 15 },
  hoursPhone: { flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'flex-start', paddingVertical: 9, paddingHorizontal: 13, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.13)' },
  hoursPhoneText: { color: theme.color.white, fontSize: 13, fontWeight: '800' },
  hoursCard: { flex: 1.15, gap: 12, padding: 22, borderRadius: 20, backgroundColor: theme.color.white },
  hoursCardCompact: { flex: 0, padding: 17 },
  hoursCardTitle: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 3 },
  hoursTitle: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 18, fontWeight: '700' },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  hoursDay: { color: theme.color.ink, fontSize: 11, fontWeight: '800' },
  hoursValue: { color: theme.color.inkSoft, fontSize: 10, textAlign: 'right', flexShrink: 1 },
  hoursClosed: { color: theme.color.coral, fontSize: 10, fontWeight: '700' },
  contactSection: { minHeight: 220, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 32, paddingTop: 53, paddingBottom: 53 },
  contactSectionCompact: { minHeight: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 20, paddingHorizontal: 20 },
  contactCopy: { flex: 1, gap: 12 },
  contactTitle: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 27, lineHeight: 35, fontWeight: '500' },
  contactDetails: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 },
  contactDetailsCompact: { flex: 0 },
  contactAddress: { flex: 1, minWidth: 175, color: theme.color.inkSoft, fontSize: 12, lineHeight: 20 },
  directions: { color: theme.color.green, fontSize: 12, fontWeight: '800', paddingVertical: 4 },
  footer: { paddingTop: 28, paddingBottom: 28, backgroundColor: theme.color.ink },
  footerCompact: { paddingTop: 24, paddingBottom: 26 },
  footerInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 },
  footerInnerCompact: { flexDirection: 'column', alignItems: 'flex-start', paddingHorizontal: 20 },
  footerTagline: { color: 'rgba(255,255,255,0.65)', fontSize: 10, marginTop: 10 },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  footerLink: { color: 'rgba(255,255,255,0.84)', fontSize: 11, fontWeight: '700' },
  footerCopyright: { width: '100%', color: 'rgba(255,255,255,0.5)', fontSize: 9 },
  contactPage: { gap: 25, paddingTop: 50, paddingBottom: 70 },
  contactPageCompact: { paddingHorizontal: 20, paddingTop: 36, paddingBottom: 48 },
  contactCard: { gap: 22, padding: 22 },
  contactCardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  contactIcon: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  contactCardCopy: { flex: 1, gap: 7 },
  contactCardTitle: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 17, fontWeight: '700' },
  contactHoursRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingTop: 4 },
  unavailable: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', alignSelf: 'center', width: '100%', maxWidth: 650, padding: 28, gap: 16 },
  bookingLayout: { flexDirection: 'row', alignItems: 'flex-start', gap: 26, paddingTop: 35, paddingBottom: 52 },
  bookingLayoutCompact: { flexDirection: 'column', paddingHorizontal: 20, paddingTop: 28 },
  bookingColumn: { flex: 1, minWidth: 0, gap: 10 },
  bookingTitle: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 37, lineHeight: 45, fontWeight: '500', marginTop: 4 },
  bookingNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 13, borderRadius: 13, backgroundColor: theme.color.mint },
  bookingNoticeText: { flex: 1, color: theme.color.ink, fontSize: 12, lineHeight: 19 },
  label: { color: theme.color.ink, fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 7 },
  summaryCard: { width: 310, gap: 11, padding: 20 },
  clinicName: { color: theme.color.ink, fontFamily: 'Georgia', fontSize: 18, lineHeight: 24, fontWeight: '700' },
  schedule: { color: theme.color.green, fontSize: 11, lineHeight: 18, fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.white, borderRadius: 12, paddingHorizontal: 14, color: theme.color.ink, fontSize: 15 },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  slot: { paddingVertical: 11, paddingHorizontal: 13, borderRadius: 10, borderWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.white },
  slotActive: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  slotUnavailable: { opacity: 0.45 },
  slotText: { color: theme.color.ink, fontSize: 12, fontWeight: '700' },
  slotTextActive: { color: theme.color.white },
  choiceList: { gap: 9 },
  choice: { padding: 14, borderRadius: 14, borderWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.white, gap: 5 },
  choiceActive: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  choiceTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  choiceTitleActive: { color: theme.color.white },
  choiceDetail: { color: theme.color.muted, fontSize: 12, lineHeight: 18 },
  choiceDetailActive: { color: theme.color.white },
  serviceChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  serviceChoice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 10, backgroundColor: theme.color.white, paddingVertical: 10, paddingHorizontal: 12 },
  serviceChoiceActive: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  serviceChoiceText: { color: theme.color.ink, fontSize: 12, fontWeight: '700' },
  serviceChoiceTextActive: { color: theme.color.white },
  consentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: theme.color.line, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.white },
  checkboxChecked: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  checkboxMark: { color: theme.color.white, fontWeight: '800' },
  consentText: { flex: 1, color: theme.color.inkSoft, fontSize: 12, lineHeight: 18 },
  small: { color: theme.color.muted, fontSize: 11, lineHeight: 18 },
  muted: { color: theme.color.muted, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  error: { color: '#8F2848', backgroundColor: theme.color.coralSoft, padding: 12, borderRadius: 10, fontSize: 12, lineHeight: 18 },
  success: { color: '#185D3A', backgroundColor: '#E8F7ED', padding: 12, borderRadius: 10, fontSize: 12, lineHeight: 18 },
});
