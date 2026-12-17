import { router, type Href } from 'expo-router';
import Head from 'expo-router/head';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowRight, CalendarDays, Clock3, Eye, HeartPulse, MapPin, Phone, Stethoscope } from 'lucide-react-native';
import { AppButton, Card } from '@/components/ui';
import { apiGet, apiPost, isBackendConfigured } from '@/lib/api';
import {
  clinicDateToday,
  getPublicTenantContext,
  type PublicClinic,
  type PublicSiteChoice,
  type PublicSiteProfile,
  type PublicTenantContext,
} from '@/lib/public-tenant';
import { scheduleWeekLines } from '@/lib/clinic-schedules';
import { useCompactLayout } from '@/lib/use-compact-layout';

type PublicSlot = {
  appointment_at: string;
  start: string;
  end: string;
  capacity: number;
  booked: number;
  available: number;
  blocked: boolean;
};

const emptyContext: PublicTenantContext = { tenant: null, site: null, clinics: [] };
const teal = '#0D7169';
const navy = '#193C4A';
const softText = '#60757D';
const noChoices: PublicSiteChoice[] = [];

function openSiteHome(siteSlug: string) {
  if (siteSlug === 'vatsalya') router.push('/');
  else router.push(`/${siteSlug}` as Href);
}

function openSiteBooking(siteSlug: string, clinicSlug?: string) {
  const path = siteSlug === 'vatsalya' ? '/book' : `/${siteSlug}/book`;
  const bookingPath = clinicSlug ? `${path}?clinic=${encodeURIComponent(clinicSlug)}` : path;
  router.push(bookingPath as Href);
}

function openSiteLocations(siteSlug: string) {
  if (siteSlug === 'vatsalya') router.push('/appointments');
  else router.push(`/${siteSlug}/appointments` as Href);
}

function useSiteContext(siteSlug: string) {
  const canLoad = isBackendConfigured && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(siteSlug);
  const initialError = !isBackendConfigured
    ? 'Online clinic information is not configured. Please contact the clinic.'
    : canLoad ? null : 'This clinic URL is invalid.';
  const [state, setState] = useState({
    siteSlug,
    context: emptyContext,
    loading: canLoad,
    error: initialError,
  });

  useEffect(() => {
    let active = true;
    if (!canLoad) return () => { active = false; };
    void getPublicTenantContext(siteSlug)
      .then((result) => {
        if (!active) return;
        setState({
          siteSlug,
          context: result,
          loading: false,
          error: result.site ? null : 'This clinic website has not been published yet.',
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState({
          siteSlug,
          context: emptyContext,
          loading: false,
          error: cause instanceof Error ? cause.message : 'Clinic information could not be loaded.',
        });
      });
    return () => { active = false; };
  }, [canLoad, siteSlug]);

  if (state.siteSlug !== siteSlug) {
    return {
      context: emptyContext,
      loading: canLoad,
      error: initialError,
    };
  }
  return state;
}

function SiteLogo({ profile }: { profile: PublicSiteProfile }) {
  const Icon = profile.brand_caption.toLowerCase().includes('eye') ? Eye : HeartPulse;
  return (
    <View style={styles.logoLockup}>
      <View style={styles.logoMark}><Icon size={22} color={teal} strokeWidth={1.8} /></View>
      <View>
        <Text style={styles.logoName}>{profile.brand_name}</Text>
        <Text style={styles.logoCaption}>{profile.brand_caption}</Text>
      </View>
    </View>
  );
}

function SiteHeader({ profile, siteSlug }: { profile: PublicSiteProfile; siteSlug: string }) {
  const compact = useCompactLayout();
  return (
    <View style={styles.header}>
      <View style={[styles.headerInner, compact && styles.headerCompact]}>
        <Pressable accessibilityRole="link" onPress={() => openSiteHome(siteSlug)}>
          <SiteLogo profile={profile} />
        </Pressable>
        {!compact ? (
          <View style={styles.headerActions}>
            <Pressable accessibilityRole="link" onPress={() => openSiteLocations(siteSlug)}><Text style={styles.headerLink}>Locations & hours</Text></Pressable>
            <Pressable accessibilityRole="link" onPress={() => router.push('/login')}><Text style={styles.headerLink}>Staff login</Text></Pressable>
            <AppButton compact onPress={() => openSiteBooking(siteSlug)}>Book an appointment</AppButton>
          </View>
        ) : (
          <AppButton compact onPress={() => openSiteBooking(siteSlug)}>Book</AppButton>
        )}
      </View>
    </View>
  );
}

function SiteFooter({ profile, siteSlug }: { profile: PublicSiteProfile; siteSlug: string }) {
  return (
    <View style={styles.footer}>
      <View style={styles.footerInner}>
        <SiteLogo profile={profile} />
        <Text style={styles.footerCopy}>{profile.clinic_name}</Text>
        <Pressable accessibilityRole="link" onPress={() => openSiteBooking(siteSlug)}>
          <View style={styles.footerLink}>
            <Text style={styles.footerLinkText}>Book a visit</Text>
            <ArrowRight size={14} color="#BEE8E2" />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

function SiteLoading({ message }: { message: string }) {
  return (
    <View style={styles.centered}>
      <ActivityIndicator color={teal} />
      <Text style={styles.bodyText}>{message}</Text>
    </View>
  );
}

function SiteUnavailable({ message }: { message: string }) {
  return (
    <View style={styles.centered}>
      <Text style={styles.unavailableTitle}>Clinic site unavailable</Text>
      <Text style={styles.bodyText}>{message}</Text>
    </View>
  );
}

function ClinicHours({ clinic }: { clinic: PublicClinic }) {
  return (
    <View style={styles.hoursList}>
      {scheduleWeekLines(clinic.schedules).map((entry) => {
        const [day, ...hours] = entry.split('  ');
        return (
          <View key={day} style={styles.hoursRow}>
            <Text style={styles.hoursDay}>{day}</Text>
            <Text style={styles.hoursValue}>{hours.join('  ')}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function ClinicPublicHome({ siteSlug }: { siteSlug: string }) {
  const { context, loading, error } = useSiteContext(siteSlug);
  const profile = context.site?.profile;
  const clinics = context.clinics;
  const isEyeCare = context.site?.template_key === 'ophthalmology';
  if (loading) return <SiteLoading message="Loading clinic information…" />;
  if (!profile) return <SiteUnavailable message={error ?? 'Please contact the clinic for assistance.'} />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.homeContent}>
      <Head>
        <title>{profile.clinic_name} | Appointments</title>
        <meta name="description" content={profile.description} />
      </Head>
      <SiteHeader profile={profile} siteSlug={siteSlug} />
      <View style={[styles.hero, isEyeCare && styles.heroEye]}>
        <View style={styles.heroInner}>
          <View style={styles.heroCopy}>
            <Text style={styles.eyebrow}>{profile.hero_eyebrow ?? 'PERSONAL, THOUGHTFUL HEALTHCARE'}</Text>
            <Text style={styles.heroTitle}>{profile.headline}</Text>
            <Text style={styles.heroDescription}>{profile.description}</Text>
            <AppButton onPress={() => openSiteBooking(siteSlug)} icon={<CalendarDays size={17} color="#FFFFFF" />}>
              Book an appointment
            </AppButton>
            {profile.phone ? <Text style={styles.heroPhone}>Call {profile.phone}</Text> : null}
          </View>
          <View style={styles.heroCard}>
            <View style={styles.heroCardIcon}>
              {isEyeCare ? <Eye size={28} color={teal} /> : <Stethoscope size={28} color={teal} />}
            </View>
            <Text style={styles.heroCardTitle}>{profile.doctor_name ?? profile.clinic_name}</Text>
            {profile.doctor_role ? <Text style={styles.heroCardSub}>{profile.doctor_role}</Text> : null}
            {profile.credentials?.map((credential) => <Text style={styles.credential} key={credential}>{credential}</Text>)}
            {profile.registration ? <Text style={styles.credential}>{profile.registration}</Text> : null}
            {profile.experience ? <Text style={styles.experience}>{profile.experience}</Text> : null}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text style={styles.eyebrow}>CARE & SERVICES</Text>
          <Text style={styles.sectionTitle}>Care, centred around you.</Text>
          <Text style={styles.bodyText}>Choose a service to discuss when you request your appointment.</Text>
        </View>
        <View style={styles.serviceGrid}>
          {(profile.service_highlights?.length ? profile.service_highlights : profile.services.map((service) => service.label))
            .map((service) => (
              <View style={styles.serviceItem} key={service}>
                <View style={styles.serviceIcon}><HeartPulse size={18} color={teal} /></View>
                <Text style={styles.serviceText}>{service}</Text>
              </View>
            ))}
        </View>
      </View>

      <View style={[styles.section, styles.locationsSection]}>
        <View style={styles.sectionHeading}>
          <Text style={styles.eyebrow}>VISIT US</Text>
          <Text style={styles.sectionTitle}>Our clinic locations</Text>
        </View>
        {clinics.length ? (
          <View style={styles.locationGrid}>
            {clinics.map((clinic) => (
              <Card key={clinic.id} style={styles.locationCard}>
                <View style={styles.locationTitleRow}>
                  <MapPin size={19} color={teal} />
                  <Text style={styles.locationTitle}>{clinic.name}</Text>
                </View>
                <Text style={styles.bodyText}>{clinic.address}</Text>
                <View style={styles.locationHoursTitle}><Clock3 size={17} color={teal} /><Text style={styles.locationHoursLabel}>Clinic hours</Text></View>
                <ClinicHours clinic={clinic} />
                {clinic.phone ? (
                  <View style={styles.locationPhone}>
                    <Phone size={15} color={teal} />
                    <Text style={styles.locationPhoneText}>{clinic.phone}</Text>
                  </View>
                ) : null}
              </Card>
            ))}
          </View>
        ) : <Text style={styles.bodyText}>Please contact the clinic to confirm location and opening hours.</Text>}
      </View>
      <View style={styles.cta}>
        <Text style={styles.ctaTitle}>Ready to book your visit?</Text>
        <Text style={styles.ctaCopy}>Choose a clinic location and a time that works for you.</Text>
        <AppButton onPress={() => openSiteBooking(siteSlug)}>View appointment times</AppButton>
      </View>
      <SiteFooter profile={profile} siteSlug={siteSlug} />
    </ScrollView>
  );
}

export function ClinicPublicLocations({ siteSlug }: { siteSlug: string }) {
  const { context, loading, error } = useSiteContext(siteSlug);
  const profile = context.site?.profile;
  if (loading) return <SiteLoading message="Loading clinic locations…" />;
  if (!profile) return <SiteUnavailable message={error ?? 'Please contact the clinic for assistance.'} />;
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.homeContent}>
      <Head>
        <title>Locations & hours | {profile.clinic_name}</title>
        <meta name="description" content={`Clinic locations and opening hours for ${profile.clinic_name}.`} />
      </Head>
      <SiteHeader profile={profile} siteSlug={siteSlug} />
      <View style={styles.locationsPage}>
        <Text style={styles.eyebrow}>VISIT US</Text>
        <Text style={styles.sectionTitle}>Locations & clinic hours</Text>
        <Text style={styles.bodyText}>Choose a location to see its schedule and appointment availability.</Text>
        <View style={styles.locationGrid}>
          {context.clinics.map((clinic) => (
            <Card key={clinic.id} style={styles.locationCard}>
              <View style={styles.locationTitleRow}>
                <MapPin size={19} color={teal} />
                <Text style={styles.locationTitle}>{clinic.name}</Text>
              </View>
              <Text style={styles.bodyText}>{clinic.address}</Text>
              <View style={styles.locationHoursTitle}><Clock3 size={17} color={teal} /><Text style={styles.locationHoursLabel}>Clinic hours</Text></View>
              <ClinicHours clinic={clinic} />
              {clinic.phone ? (
                <View style={styles.locationPhone}>
                  <Phone size={15} color={teal} />
                  <Text style={styles.locationPhoneText}>{clinic.phone}</Text>
                </View>
              ) : null}
              <AppButton compact onPress={() => openSiteBooking(siteSlug, clinic.slug)}>Book at this clinic</AppButton>
            </Card>
          ))}
        </View>
        {profile.email ? <Text style={styles.bodyText}>Email: {profile.email}</Text> : null}
      </View>
      <SiteFooter profile={profile} siteSlug={siteSlug} />
    </ScrollView>
  );
}

function subscribeToToday() {
  return () => {};
}

function getServerToday() {
  return '';
}

export function ClinicPublicBooking({ siteSlug, initialClinicSlug = '' }: {
  siteSlug: string;
  initialClinicSlug?: string;
}) {
  const { context, loading, error } = useSiteContext(siteSlug);
  const profile = context.site?.profile;
  const compact = useCompactLayout();
  const today = useSyncExternalStore(subscribeToToday, clinicDateToday, getServerToday);
  const [selectedClinicSlug, setSelectedClinicSlug] = useState(initialClinicSlug);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const date = selectedDate ?? today;
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<PublicSlot | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState('');
  const [selectedService, setSelectedService] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const slotRequestId = useRef(0);
  const clinics = context.clinics;
  const clinic = clinics.find((item) => item.slug === selectedClinicSlug) ?? clinics[0] ?? null;
  const specialties = profile?.specialties ?? noChoices;
  const services = profile?.services ?? noChoices;
  const specialty = specialties.some((choice) => choice.value === selectedSpecialty)
    ? selectedSpecialty
    : specialties[0]?.value ?? '';
  const service = services.some((choice) => choice.value === selectedService)
    ? selectedService
    : services[0]?.value ?? '';

  const loadSlots = useCallback(async () => {
    const requestId = ++slotRequestId.current;
    if (!context.site) {
      setSlotsLoading(false);
      setSlotsError('This clinic website is not available for online booking.');
      return;
    }
    if (!clinic || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setSlotsLoading(false);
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
        site_slug: siteSlug,
      });
      if (requestId !== slotRequestId.current) return;
      setSlots(response.slots);
      if (!response.slots.length) setSlotsError('No appointment times are available on this date.');
    } catch (cause: unknown) {
      if (requestId !== slotRequestId.current) return;
      setSlotsError(cause instanceof Error ? cause.message : 'Appointment times could not be loaded.');
    } finally {
      if (requestId === slotRequestId.current) setSlotsLoading(false);
    }
  }, [clinic, context.site, date, siteSlug]);

  useEffect(() => {
    if (context.site && clinic && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const timer = setTimeout(() => { void loadSlots(); }, 0);
      return () => {
        clearTimeout(timer);
        slotRequestId.current += 1;
      };
    }
    return undefined;
  }, [context.site, clinic, date, loadSlots]);

  const submitBooking = async () => {
    if (!clinic || !selectedSlot) {
      setFormError('Choose an available appointment time.');
      return;
    }
    if (name.trim().length < 2 || phone.trim().length < 8) {
      setFormError('Enter the patient’s name and a valid mobile number.');
      return;
    }
    if (!specialty || !service) {
      setFormError('Choose an appointment type and service.');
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
        site_slug: siteSlug,
        clinic_slug: clinic.slug,
        service_type: service,
        specialty,
        appointment_at: new Date(`${selectedSlot.appointment_at.replace(' ', 'T')}Z`).toISOString(),
        patient_name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        relationship: 'self',
        consent,
      }, { site_slug: siteSlug });
      setMessage(`Your appointment is confirmed. Reference: ${result.id.slice(0, 8).toUpperCase()}`);
      setSelectedSlot(null);
      await loadSlots();
    } catch (cause: unknown) {
      setFormError(cause instanceof Error ? cause.message : 'The appointment could not be booked.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <SiteLoading message="Checking appointment availability…" />;
  if (!profile) return <SiteUnavailable message={error ?? 'Please contact the clinic for assistance.'} />;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.bookingPage}>
      <Head>
        <title>Book an appointment | {profile.clinic_name}</title>
        <meta name="description" content={`Request an appointment at ${profile.clinic_name}.`} />
      </Head>
      <SiteHeader profile={profile} siteSlug={siteSlug} />
      <View style={[styles.bookingLayout, compact && styles.bookingLayoutCompact]}>
        <View style={styles.bookingMain}>
          <Text style={styles.eyebrow}>A TIME THAT WORKS FOR YOU</Text>
          <Text style={styles.bookingTitle}>Book an appointment</Text>
          <Text style={styles.bodyText}>Choose your appointment type and service, then select an available time.</Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {message ? <Text style={styles.successText}>{message}</Text> : null}
          {formError ? <Text accessibilityLiveRegion="assertive" style={styles.errorText}>{formError}</Text> : null}

          {clinics.length > 1 ? (
            <View style={styles.formGroup}>
              <Text style={styles.label}>Clinic location</Text>
              <View style={styles.choiceList}>
                {clinics.map((item) => (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: clinic?.slug === item.slug }}
                    key={item.id}
                    onPress={() => {
                      slotRequestId.current += 1;
                      setSlotsLoading(false);
                      setSelectedClinicSlug(item.slug);
                      setSlots([]);
                      setSelectedSlot(null);
                    }}
                    style={[styles.choice, clinic?.slug === item.slug && styles.choiceActive]}
                  >
                    <Text style={styles.choiceTitle}>{item.name}</Text>
                    <Text style={styles.choiceDetail}>{item.address}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.formGroup}>
            <Text style={styles.label}>Appointment type</Text>
            <View style={styles.choiceList}>
              {specialties.map((choice) => <ChoiceButton key={choice.value} choice={choice} selected={specialty === choice.value} onSelect={setSelectedSpecialty} />)}
            </View>
          </View>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Service</Text>
            <View style={styles.choiceList}>
              {services.map((choice) => <ChoiceButton key={choice.value} choice={choice} selected={service === choice.value} onSelect={setSelectedService} />)}
            </View>
          </View>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Appointment date (clinic local time)</Text>
            <TextInput
              accessibilityLabel="Appointment date in YYYY-MM-DD format"
              autoCapitalize="none"
              onChangeText={(value) => {
                slotRequestId.current += 1;
                setSlotsLoading(false);
                setSelectedDate(value);
                setSlots([]);
                setSelectedSlot(null);
              }}
              placeholder="YYYY-MM-DD"
              style={styles.input}
              value={date}
            />
            <AppButton onPress={() => void loadSlots()} disabled={slotsLoading || !clinic}>
              {slotsLoading ? 'Checking availability…' : 'Check available times'}
            </AppButton>
            {slotsError ? <Text style={styles.errorText}>{slotsError}</Text> : null}
            {slots.length ? (
              <View style={styles.slotGrid}>
                {slots.map((slot) => (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: selectedSlot?.appointment_at === slot.appointment_at, disabled: slot.blocked || slot.available === 0 }}
                    disabled={slot.blocked || slot.available === 0}
                    key={slot.appointment_at}
                    onPress={() => setSelectedSlot(slot)}
                    style={[styles.slot, selectedSlot?.appointment_at === slot.appointment_at && styles.slotActive, (slot.blocked || slot.available === 0) && styles.slotDisabled]}
                  >
                    <Text style={[styles.slotText, selectedSlot?.appointment_at === slot.appointment_at && styles.slotTextActive]}>
                      {slot.start}–{slot.end}{slot.available === 0 ? ' · Full' : ` · ${slot.available} left`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          <View style={styles.formGroup}>
            <Text style={styles.label}>Patient contact details</Text>
            <TextInput autoComplete="name" onChangeText={setName} placeholder="Patient’s full name" style={styles.input} value={name} />
            <TextInput autoComplete="tel" keyboardType="phone-pad" onChangeText={setPhone} placeholder="Mobile number" style={styles.input} value={phone} />
            <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="Email (optional)" style={styles.input} value={email} />
          </View>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent((current) => !current)} style={styles.consentRow}>
            <View style={[styles.checkbox, consent && styles.checkboxChecked]}>{consent ? <Text style={styles.checkboxCheck}>✓</Text> : null}</View>
            <Text style={styles.consentText}>I agree that {profile.clinic_name} may use these details to arrange and manage this appointment.</Text>
          </Pressable>
          <AppButton onPress={() => void submitBooking()} disabled={busy}>
            {busy ? 'Booking…' : selectedSlot ? 'Confirm appointment' : 'Continue booking'}
          </AppButton>
          <Text style={styles.disclaimer}>Please do not include symptoms or medical details here. For urgent concerns, contact local emergency services.</Text>
        </View>
        <Card style={styles.summaryCard}>
          <View style={styles.summaryIcon}><CalendarDays size={21} color={teal} /></View>
          <Text style={styles.summaryEyebrow}>YOUR CLINIC</Text>
          <Text style={styles.summaryTitle}>{clinic?.name ?? profile.clinic_name}</Text>
          {clinic?.address ? <Text style={styles.bodyText}>{clinic.address}</Text> : null}
          {clinic ? <ClinicHours clinic={clinic} /> : null}
          {clinic?.slot_duration_minutes ? (
            <Text style={styles.summaryCapacity}>
              {clinic.slot_duration_minutes}-minute slots · {clinic.appointments_per_slot ?? 1} appointments per slot
            </Text>
          ) : null}
          {clinic?.phone || profile.phone ? (
            <View style={styles.summaryPhone}>
              <Phone size={15} color={teal} />
              <Text style={styles.locationPhoneText}>{clinic?.phone || profile.phone}</Text>
            </View>
          ) : null}
        </Card>
      </View>
      <SiteFooter profile={profile} siteSlug={siteSlug} />
    </ScrollView>
  );
}

function ChoiceButton({ choice, selected, onSelect }: {
  choice: PublicSiteChoice;
  selected: boolean;
  onSelect: (value: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={() => onSelect(choice.value)}
      style={[styles.choice, selected && styles.choiceActive]}
    >
      <Text style={[styles.choiceTitle, selected && styles.choiceTitleActive]}>{choice.label}</Text>
      {choice.description ? <Text style={styles.choiceDetail}>{choice.description}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FFFFFF' },
  homeContent: { paddingBottom: 0 },
  header: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E5ECEC' },
  headerInner: { width: '100%', maxWidth: 1160, minHeight: 76, alignSelf: 'center', paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  headerCompact: { minHeight: 66, paddingHorizontal: 16 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  headerLink: { color: '#29444F', fontSize: 13, fontWeight: '600' },
  logoLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoMark: { width: 42, height: 42, borderRadius: 22, borderWidth: 1, borderColor: '#D5E4E2', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F6FAF9' },
  logoName: { color: navy, fontSize: 18, fontWeight: '800' },
  logoCaption: { color: teal, fontSize: 9, fontWeight: '800', letterSpacing: 1.8, marginTop: 1 },
  hero: { backgroundColor: '#EAF3F0', paddingVertical: 68, paddingHorizontal: 24 },
  heroEye: { backgroundColor: '#EDF3FA' },
  heroInner: { width: '100%', maxWidth: 1120, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 48, flexWrap: 'wrap' },
  heroCopy: { flex: 1, minWidth: 280, maxWidth: 620 },
  eyebrow: { color: teal, fontSize: 11, fontWeight: '800', letterSpacing: 1.7, marginBottom: 14 },
  heroTitle: { color: navy, fontSize: 48, lineHeight: 56, fontWeight: '800', letterSpacing: -1.2, marginBottom: 16 },
  heroDescription: { color: '#425D66', fontSize: 17, lineHeight: 27, maxWidth: 590, marginBottom: 24 },
  heroPhone: { color: softText, fontSize: 13, marginTop: 14 },
  heroCard: { width: 330, maxWidth: '100%', padding: 26, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DFE9E7', shadowColor: '#163B48', shadowOpacity: 0.08, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 3 },
  heroCardIcon: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#E6F3F0', marginBottom: 18 },
  heroCardTitle: { color: navy, fontSize: 19, fontWeight: '800', marginBottom: 6 },
  heroCardSub: { color: teal, fontSize: 13, fontWeight: '700', marginBottom: 10 },
  credential: { color: softText, fontSize: 12, lineHeight: 19 },
  experience: { color: navy, fontSize: 12, fontWeight: '700', marginTop: 12 },
  section: { paddingVertical: 60, paddingHorizontal: 24, width: '100%', maxWidth: 1160, alignSelf: 'center' },
  sectionHeading: { maxWidth: 650, marginBottom: 28 },
  sectionTitle: { color: navy, fontSize: 31, fontWeight: '800', lineHeight: 38, marginBottom: 10 },
  bodyText: { color: softText, fontSize: 14, lineHeight: 22 },
  serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  serviceItem: { width: '31%', minWidth: 220, minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderWidth: 1, borderColor: '#E3EBE9', borderRadius: 12, backgroundColor: '#FFFFFF' },
  serviceIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#E9F4F1' },
  serviceText: { flex: 1, color: navy, fontSize: 14, fontWeight: '700' },
  locationsSection: { maxWidth: '100%', backgroundColor: '#F7FAF9', paddingHorizontal: 24 },
  locationsPage: { width: '100%', maxWidth: 1120, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 46, gap: 16 },
  locationGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  locationCard: { width: 350, maxWidth: '100%', padding: 22, gap: 12 },
  locationTitleRow: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  locationTitle: { flex: 1, color: navy, fontSize: 17, fontWeight: '800' },
  locationHoursTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  locationHoursLabel: { color: navy, fontSize: 13, fontWeight: '800' },
  hoursList: { gap: 6 },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  hoursDay: { color: navy, fontSize: 12, fontWeight: '700' },
  hoursValue: { color: softText, fontSize: 12, textAlign: 'right', flexShrink: 1 },
  locationPhone: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4 },
  locationPhoneText: { color: teal, fontSize: 13, fontWeight: '700' },
  cta: { paddingVertical: 48, paddingHorizontal: 24, alignItems: 'center', backgroundColor: '#EAF3F0', gap: 12 },
  ctaTitle: { color: navy, fontSize: 27, fontWeight: '800', textAlign: 'center' },
  ctaCopy: { color: softText, fontSize: 14, textAlign: 'center', marginBottom: 8 },
  footer: { backgroundColor: '#183C47', paddingVertical: 24, paddingHorizontal: 24 },
  footerInner: { width: '100%', maxWidth: 1120, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 },
  footerCopy: { color: '#D6E4E5', fontSize: 12 },
  footerLink: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  footerLinkText: { color: '#BEE8E2', fontSize: 12, fontWeight: '700' },
  centered: { flex: 1, minHeight: 320, padding: 28, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: '#F7FAF9' },
  unavailableTitle: { color: navy, fontSize: 24, fontWeight: '800' },
  bookingPage: { paddingBottom: 0 },
  bookingLayout: { width: '100%', maxWidth: 1120, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 42, flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  bookingLayoutCompact: { flexDirection: 'column', paddingHorizontal: 16, paddingTop: 28 },
  bookingMain: { flex: 1, minWidth: 0, gap: 14 },
  bookingTitle: { color: navy, fontSize: 36, lineHeight: 42, fontWeight: '800' },
  formGroup: { gap: 10, marginTop: 12 },
  label: { color: navy, fontSize: 14, fontWeight: '800' },
  choiceList: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: { minWidth: 140, flexGrow: 1, padding: 13, borderRadius: 10, borderWidth: 1, borderColor: '#DFE8E6', backgroundColor: '#FFFFFF' },
  choiceActive: { borderColor: teal, backgroundColor: '#EFF8F6' },
  choiceTitle: { color: navy, fontSize: 13, fontWeight: '800' },
  choiceTitleActive: { color: teal },
  choiceDetail: { color: softText, fontSize: 12, lineHeight: 17, marginTop: 4 },
  input: { minHeight: 46, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 9, borderWidth: 1, borderColor: '#D8E3E1', color: navy, backgroundColor: '#FFFFFF' },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: '#D8E3E1', backgroundColor: '#FFFFFF' },
  slotActive: { backgroundColor: teal, borderColor: teal },
  slotDisabled: { opacity: 0.45 },
  slotText: { color: navy, fontSize: 12, fontWeight: '700' },
  slotTextActive: { color: '#FFFFFF' },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginVertical: 6 },
  checkbox: { width: 19, height: 19, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1, borderColor: '#AEBFBC' },
  checkboxChecked: { borderColor: teal, backgroundColor: teal },
  checkboxCheck: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  consentText: { flex: 1, color: softText, fontSize: 12, lineHeight: 18 },
  disclaimer: { color: '#6A7B80', fontSize: 11, lineHeight: 16 },
  errorText: { color: '#A13B4D', fontSize: 13, lineHeight: 19 },
  successText: { color: '#11745D', fontSize: 13, lineHeight: 19 },
  summaryCard: { width: 310, maxWidth: '100%', padding: 22, gap: 14 },
  summaryIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#E9F4F1' },
  summaryEyebrow: { color: teal, fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  summaryTitle: { color: navy, fontSize: 18, fontWeight: '800' },
  summaryCapacity: { color: softText, fontSize: 12 },
  summaryPhone: { flexDirection: 'row', alignItems: 'center', gap: 7 },
});
