import { Link, router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import type { ReactNode } from 'react';
import {
  ArrowRight,
  Baby,
  CalendarDays,
  ChevronDown,
  Eye,
  Clock3,
  Heart,
  HeartPulse,
  MapPin,
  Menu,
  Phone,
  ShieldPlus,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AccessibilityInfo,
  Animated,
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { AppButton, Card } from '@/components/ui';
import { clinicBrand, type AppointmentServiceCode, type ClinicSpecialty } from '@/constants/clinic-brand';
import { theme } from '@/constants/theme';
import { apiGet, apiPost, isBackendConfigured } from '@/lib/api';
import { useCompactLayout } from '@/lib/use-compact-layout';
import {
  clinicDateToday,
  getPublicTenantContext,
  type PublicClinic,
  type PublicTenantContext,
} from '@/lib/public-tenant';
import { scheduleWeekLines } from '@/lib/clinic-schedules';

type PublicSlot = {
  appointment_at: string;
  start: string;
  end: string;
  capacity: number;
  booked: number;
  available: number;
  blocked: boolean;
};

type PageState = {
  context: PublicTenantContext;
  bookingReady: boolean;
  error: string | null;
  loading: boolean;
};

const primaryLocation = clinicBrand.locations[0];
const clinicAddress = primaryLocation?.address ?? '';
const clinicPhone = clinicBrand.phone;
const clinicMapUrl = primaryLocation?.mapUrl ?? '';

const defaultClinic: PublicClinic = {
  id: primaryLocation?.id ?? 'clinic',
  slug: primaryLocation?.slug ?? 'clinic',
  name: primaryLocation?.name ?? clinicBrand.clinicName,
  address: clinicAddress,
  phone: primaryLocation?.phone ?? clinicPhone,
  map_url: clinicMapUrl,
  schedules: primaryLocation?.schedules ?? [],
};

function clinicWeeklyHours(clinic: PublicClinic) {
  return scheduleWeekLines(clinic.schedules).map((line) => {
    const separator = line.indexOf('  ');
    return { day: line.slice(0, separator), hours: line.slice(separator + 2) };
  });
}

const defaultContext: PublicTenantContext = {
  tenant: { id: 'local-preview', slug: clinicBrand.tenantSlug, name: clinicBrand.tenantName },
  site: null,
  clinics: clinicBrand.locations.map((location) => ({
    id: location.id,
    slug: location.slug,
    name: location.name,
    address: location.address,
    phone: location.phone,
    map_url: location.mapUrl,
    schedules: location.schedules,
  })),
};

async function openClinicLink(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Link unavailable', 'This clinic link could not be opened on your device.');
  }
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
    void getPublicTenantContext(clinicBrand.tenantSlug)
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
      {clinicBrand.id === 'dr-tanvi'
        ? <Eye size={compact ? 18 : 22} color={inverse ? theme.color.white : theme.color.green} strokeWidth={1.8} />
        : <HeartPulse size={compact ? 18 : 22} color={inverse ? theme.color.white : '#0D7169'} strokeWidth={1.8} />}
      <View style={[styles.markDot, compact && styles.markDotCompact]} />
    </View>
  );
}

function BrandLockup({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <View style={[styles.brandLockup, compact && styles.brandLockupCompact]}>
      <ClinicMark inverse={light} compact={compact} />
      <View style={styles.brandTextWrap}>
        <Text style={[styles.brand, light && styles.brandLight, compact && styles.brandCompact]}>
          {clinicBrand.id === 'dr-tanvi' ? "Dr. Tanvi's" : 'Vatsalya'}
        </Text>
        <Text style={[styles.brandCaption, light && styles.brandCaptionLight, compact && styles.brandCaptionCompact]}>
          {clinicBrand.id === 'dr-tanvi' ? 'EYE CARE' : 'MOTHER & CHILD CARE'}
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

function HomeHeader({ compact, navigateToSection }: {
  compact: boolean;
  navigateToSection?: (section: 'care' | 'team') => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = (section: 'care' | 'team') => {
    if (navigateToSection) {
      navigateToSection(section);
      return;
    }
    router.push({ pathname: '/', params: { section } });
  };

  return (
    <View style={styles.headerShell}>
      <View style={[styles.header, styles.container, compact && styles.headerCompact]}>
        <BrandLockup compact={compact} />
        <View style={styles.headerActions}>
          {!compact ? (
            clinicBrand.id === 'dr-tanvi' ? (
              <>
                <Link href="/appointments" style={styles.headerLink}>Locations & hours</Link>
                <Link href="/contact" style={styles.headerLink}>Contact</Link>
                <Link href="/login" style={styles.headerLink}>Staff sign in</Link>
                <AppButton
                  compact
                  variant="primary"
                  style={styles.headerBookButton}
                  onPress={() => router.push('/book')}
                >
                  Book a visit
                </AppButton>
              </>
            ) : (
              <>
                <Pressable accessibilityRole="link" onPress={() => navigate('care')}><Text style={styles.headerLink}>Our care</Text></Pressable>
                <Pressable accessibilityRole="link" onPress={() => navigate('team')}><Text style={styles.headerLink}>Meet the team</Text></Pressable>
                <Link href="/contact" style={styles.headerLink}>Find us</Link>
                <Link href="/login" style={styles.headerLink}>Staff login</Link>
                <AppButton
                  compact
                  variant="primary"
                  style={styles.headerBookButton}
                  onPress={() => router.push('/book')}
                >
                  Book your visit
                </AppButton>
              </>
            )
          ) : null}
          {compact ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              accessibilityState={{ expanded: menuOpen }}
              onPress={() => setMenuOpen((open) => !open)}
              style={styles.mobileMenuButton}
            >
              {menuOpen ? <X size={19} color="#0D655F" /> : <Menu size={19} color="#0D655F" />}
            </Pressable>
          ) : null}
        </View>
      </View>
      {compact && menuOpen ? (
        <View style={styles.mobileNavMenu}>
          {clinicBrand.id === 'dr-tanvi' ? (
            <>
              <Pressable accessibilityRole="link" onPress={() => { setMenuOpen(false); router.push('/appointments'); }} style={styles.mobileNavLink}>
                <Text style={styles.mobileNavText}>Locations & hours</Text><ArrowRight size={15} color="#0D776D" />
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { setMenuOpen(false); router.push('/contact'); }} style={styles.mobileNavLink}>
                <Text style={styles.mobileNavText}>Contact</Text><ArrowRight size={15} color="#0D776D" />
              </Pressable>
            </>
          ) : (
            <>
              <Pressable accessibilityRole="link" onPress={() => { setMenuOpen(false); navigate('care'); }} style={styles.mobileNavLink}>
                <Text style={styles.mobileNavText}>Our care</Text><ArrowRight size={15} color="#0D776D" />
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { setMenuOpen(false); navigate('team'); }} style={styles.mobileNavLink}>
                <Text style={styles.mobileNavText}>Meet the team</Text><ArrowRight size={15} color="#0D776D" />
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { setMenuOpen(false); router.push('/contact'); }} style={styles.mobileNavLink}>
                <Text style={styles.mobileNavText}>Find us</Text><ArrowRight size={15} color="#0D776D" />
              </Pressable>
            </>
          )}
          <Pressable accessibilityRole="link" onPress={() => { setMenuOpen(false); router.push('/login'); }} style={styles.mobileNavLink}>
            <Text style={styles.mobileNavText}>{clinicBrand.id === 'dr-tanvi' ? 'Staff sign in' : 'Staff login'}</Text><ArrowRight size={15} color="#0D776D" />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setMenuOpen(false); router.push('/book'); }} style={styles.mobileNavBookButton}>
            <CalendarDays size={16} color="#FFFFFF" />
            <Text style={styles.mobileNavBookText}>{clinicBrand.id === 'dr-tanvi' ? 'Book a visit' : 'Book your visit'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function useReducedMotionPreference() {
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReducedMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reducedMotion;
}

function ScrollReveal({ children, scrollY, reducedMotion, onLayout }: {
  children: ReactNode;
  scrollY: Animated.Value;
  reducedMotion: boolean;
  onLayout?: (top: number) => void;
}) {
  const { height } = useWindowDimensions();
  const [top, setTop] = useState<number | null>(null);

  const start = Math.max(0, (top ?? 0) - height * 0.84);
  const end = Math.max(start + 1, (top ?? 0) - height * 0.62);
  const opacity = scrollY.interpolate({
    inputRange: [start, end],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const translateY = scrollY.interpolate({
    inputRange: [start, end],
    outputRange: [20, 0],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      onLayout={(event) => {
        const layoutTop = event.nativeEvent.layout.y;
        setTop(layoutTop);
        onLayout?.(layoutTop);
      }}
      style={[
        styles.reveal,
        !reducedMotion && top !== null && top >= height * 0.78
          ? { opacity, transform: [{ translateY }] }
          : null,
      ]}
    >
      {children}
    </Animated.View>
  );
}

function AnimatedCounter({ value, reducedMotion }: { value: number; reducedMotion: boolean }) {
  const [count, setCount] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion) {
      progress.setValue(value);
      return;
    }

    const listener = progress.addListener(({ value: current }) => {
      setCount(Math.min(value, Math.floor(current)));
    });
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: value,
      duration: 900,
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
      progress.removeListener(listener);
    };
  }, [progress, reducedMotion, value]);

  return <Text style={styles.statValue}>{reducedMotion ? value : count}</Text>;
}

function HeroAtmosphere({ reducedMotion }: { reducedMotion: boolean }) {
  const [drift] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion) {
      drift.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 9000, useNativeDriver: false }),
        Animated.timing(drift, { toValue: 0, duration: 9000, useNativeDriver: false }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [drift, reducedMotion]);

  const floatY = drift.interpolate({ inputRange: [0, 1], outputRange: [-14, 14] });
  const reverseFloatY = drift.interpolate({ inputRange: [0, 1], outputRange: [10, -10] });
  const scale = drift.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.04] });
  const opacity = drift.interpolate({ inputRange: [0, 1], outputRange: [0.62, 0.9] });

  return (
    <View style={styles.heroBackdropShade} pointerEvents="none">
      <Animated.View style={[styles.heroGlow, { opacity, transform: [{ translateY: floatY }, { scale }] }]} />
      <View style={styles.heroWaveBack} />
      <View style={styles.heroWaveFront} />
      <Animated.View style={[styles.heroOrb, { opacity, transform: [{ translateY: reverseFloatY }] }]} />
    </View>
  );
}

export function TenantPublicHome() {
  const compact = useCompactLayout();
  const { loading, context } = usePublicTenant();
  const clinic = context.clinics[0] ?? defaultClinic;
  const weeklyHours = clinicWeeklyHours(clinic);
  const [scrollY] = useState(() => new Animated.Value(0));
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const { section: requestedSection } = useLocalSearchParams<{ section?: string }>();
  const [sectionOffsets, setSectionOffsets] = useState<{ care?: number; team?: number }>({});
  const reducedMotion = useReducedMotionPreference();
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const navigateToSection = (section: 'care' | 'team') => {
    const top = sectionOffsets[section];
    if (top !== undefined) {
      scrollRef.current?.scrollTo({ y: top, animated: !reducedMotion });
    }
  };

  useEffect(() => {
    if (requestedSection !== 'care' && requestedSection !== 'team') return;
    const top = sectionOffsets[requestedSection];
    if (top !== undefined) {
      scrollRef.current?.scrollTo({ y: top, animated: !reducedMotion });
    }
  }, [reducedMotion, requestedSection, sectionOffsets]);

  if (loading) return <LoadingPanel message="Opening the Vatsalya clinic website…" />;

  return (
    <>
      <Head>
        <title>Vatsalya Clinic | Mother & Child Care in Mapusa, Goa</title>
        <meta
          name="description"
          content="Vatsalya Mother and Child Care Clinic in Mapusa, Goa offers women’s health, maternity care, paediatrics and newborn care in a welcoming family-first clinic."
        />
        <meta property="og:title" content="Vatsalya Clinic | Mother & Child Care in Mapusa, Goa" />
        <meta
          property="og:description"
          content="Thoughtful care for women, newborns and growing families at Vatsalya Clinic in Mapusa, Goa."
        />
        <meta property="og:type" content="website" />
      </Head>
      <Animated.ScrollView
        ref={scrollRef}
        style={[styles.page, styles.homePage]}
        contentContainerStyle={styles.homeContent}
        onScroll={(event) => scrollY.setValue(event.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        <HomeHeader compact={compact} navigateToSection={navigateToSection} />

        <ScrollReveal
          scrollY={scrollY}
          reducedMotion={reducedMotion}
        >
          <View style={[styles.heroFrame, compact && styles.heroFrameCompact]}>
            <HeroAtmosphere reducedMotion={reducedMotion} />
            <View style={[styles.hero, styles.container, compact && styles.heroCompact]}>
              <View style={[styles.heroCopy, compact && styles.heroCopyCompact]}>
                <View style={styles.welcomePill}>
                  <Sparkles size={14} color="#0D776D" />
                  <Text style={styles.welcomeText}>WOMEN · NEWBORNS · GROWING FAMILIES</Text>
                </View>
                <Text style={[styles.heroTitle, compact && styles.heroTitleCompact]}>
                  Your Health,{'\n'}<Text style={styles.heroTitleAccent}>Our Priority.</Text>
                </Text>
                <Text style={styles.heroBody}>
                  Thoughtful care for women, little beginnings and every milestone in between — all close to home in Mapusa.
                </Text>
                <View style={[styles.heroActions, compact && styles.heroActionsCompact]}>
                  <AppButton
                    variant="primary"
                    style={styles.heroBookButton}
                    onPress={() => router.push('/book')}
                    icon={<CalendarDays size={16} color="#FFFFFF" />}
                  >
                    Book an appointment
                  </AppButton>
                  <Pressable onPress={() => void openClinicLink(`tel:${clinicPhone.replace(/[^\d+]/g, '')}`)} style={styles.callLink} accessibilityRole="link">
                    <Phone size={17} color="#24515A" />
                    <Text style={styles.callLinkText}>Call the clinic</Text>
                  </Pressable>
                </View>
                <View style={styles.heroLocation}>
                  <MapPin size={15} color="#0D776D" />
                  <Text style={styles.heroLocationText}>Mapusa, Goa · A little care, close to home</Text>
                </View>
                <View style={styles.heroProof}>
                  <View style={styles.proofFaces}>
                    <View style={styles.proofFace}><HeartPulse size={13} color="#0D776D" /></View>
                    <View style={[styles.proofFace, styles.proofFaceSecond]}><Baby size={13} color="#0D776D" /></View>
                  </View>
                  <Text style={styles.proofCopy}>Women’s care & child health, together</Text>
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
                  <View style={styles.photoBadgeIcon}><Heart size={15} color="#FFFFFF" fill="#FFFFFF" /></View>
                  <View style={styles.photoBadgeCopy}>
                    <Text style={styles.photoBadgeText}>Care for every new beginning</Text>
                    <Text style={styles.photoBadgeSubtext}>A familiar team, right here in Mapusa</Text>
                  </View>
                </View>
                {!compact ? (
                  <View style={styles.floatingCareCard}>
                    <View style={styles.floatingCareIcon}><ShieldPlus size={18} color="#0D776D" /></View>
                    <View><Text style={styles.floatingCareTitle}>Gentle, trusted care</Text><Text style={styles.floatingCareCopy}>For every stage of your family’s journey</Text></View>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </ScrollReveal>

      <ScrollReveal
        scrollY={scrollY}
        reducedMotion={reducedMotion}
      >
        <View style={[styles.trustStrip, styles.container, compact && styles.trustStripCompact]}>
          <View style={styles.trustItem}>
            <Baby size={19} color="#0D776D" />
            <Text style={styles.trustText}>Mother & baby care</Text>
          </View>
          <View style={styles.trustDivider} />
          <View style={styles.trustItem}>
            <HeartPulse size={19} color="#0D776D" />
            <Text style={styles.trustText}>Women’s health</Text>
          </View>
          <View style={styles.trustDivider} />
          <View style={styles.trustItem}>
            <MapPin size={18} color="#0D776D" />
            <Text style={styles.trustText}>Proudly rooted in Mapusa</Text>
          </View>
        </View>
      </ScrollReveal>

      <ScrollReveal
        scrollY={scrollY}
        reducedMotion={reducedMotion}
        onLayout={(top) => {
          setSectionOffsets((current) => current.care === top ? current : { ...current, care: top });
        }}
      >
        <View nativeID="care" style={[styles.section, styles.container, compact && styles.sectionCompact]}>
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
      </ScrollReveal>

      <ScrollReveal scrollY={scrollY} reducedMotion={reducedMotion}>
        <View style={[styles.whySection, compact && styles.whySectionCompact]}>
          <View style={[styles.whyInner, compact && styles.whyInnerCompact, styles.container]}>
            <View style={[styles.whyCopy, compact && styles.whyCopyCompact]}>
              <Text style={styles.eyebrow}>A MORE PERSONAL KIND OF CARE</Text>
              <Text style={styles.whyTitle}>Good care feels like being listened to.</Text>
              <Text style={styles.body}>A calm, welcoming clinic where your questions matter and your family is cared for with patience, warmth and respect.</Text>
              <Pressable onPress={() => router.push('/contact')} style={styles.textAction}>
                <Text style={styles.textActionLabel}>Get to know our clinic</Text>
                <ArrowRight size={16} color="#0D776D" />
              </Pressable>
            </View>
            <View style={[styles.whyPoints, compact && styles.whyPointsCompact]}>
              <View style={styles.whyPoint}>
                <View style={styles.whyIcon}><HeartPulse size={19} color="#0D776D" /></View>
                <View style={styles.whyPointCopy}><Text style={styles.whyPointTitle}>Care that works together</Text><Text style={styles.whyPointText}>Women’s health and child care in one familiar clinic.</Text></View>
              </View>
              <View style={styles.whyPoint}>
                <View style={[styles.whyIcon, styles.whyIconCoral]}><Heart size={19} color="#0D776D" /></View>
                <View style={styles.whyPointCopy}><Text style={styles.whyPointTitle}>A gentle, family-first approach</Text><Text style={styles.whyPointText}>Time, reassurance and clear guidance at every visit.</Text></View>
              </View>
              <View style={styles.whyPoint}>
                <View style={styles.whyIcon}><MapPin size={19} color="#0D776D" /></View>
                <View style={styles.whyPointCopy}><Text style={styles.whyPointTitle}>Here in your community</Text><Text style={styles.whyPointText}>Conveniently located in Mapusa, Goa.</Text></View>
              </View>
            </View>
          </View>
        </View>
      </ScrollReveal>

      <ScrollReveal
        scrollY={scrollY}
        reducedMotion={reducedMotion}
        onLayout={(top) => {
          setSectionOffsets((current) => current.team === top ? current : { ...current, team: top });
        }}
      >
        <View nativeID="team" style={[styles.doctorsSection, compact && styles.doctorsSectionCompact]}>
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
      </ScrollReveal>

      <ScrollReveal scrollY={scrollY} reducedMotion={reducedMotion}>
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
            <View style={[styles.storyCopy, compact && styles.storyCopyCompact]}>
              <Text style={styles.eyebrow}>A PLACE TO FEEL AT EASE</Text>
              <Text style={styles.storyTitle}>A little more comfort, at every visit.</Text>
              <Text style={styles.body}>
                From a friendly hello at reception to a welcoming space for little ones, we want every family to feel cared for from the moment they arrive.
              </Text>
              <Pressable onPress={() => void openClinicLink(clinicMapUrl)} style={styles.textAction} accessibilityRole="link">
                <MapPin size={16} color="#0D776D" />
                <Text style={styles.textActionLabel}>Find us in Mapusa</Text>
                <ArrowRight size={15} color="#0D776D" />
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollReveal>

      <ScrollReveal scrollY={scrollY} reducedMotion={reducedMotion}>
        <View style={[styles.statsStrip, compact && styles.statsStripCompact]}>
          <View style={[styles.statsInner, styles.container, compact && styles.statsInnerCompact]}>
            <View style={[styles.statItem, compact && styles.statItemCompact]}><AnimatedCounter value={2} reducedMotion={reducedMotion} /><Text style={[styles.statLabel, compact && styles.statLabelCompact]}>specialties, one caring team</Text></View>
            <View style={[styles.statDivider, compact && styles.statDividerCompact]} />
            <View style={[styles.statItem, compact && styles.statItemCompact]}><AnimatedCounter value={6} reducedMotion={reducedMotion} /><Text style={[styles.statLabel, compact && styles.statLabelCompact]}>days a week, here for you</Text></View>
            <View style={[styles.statDivider, compact && styles.statDividerCompact]} />
            <View style={[styles.statItem, compact && styles.statItemCompact]}><AnimatedCounter value={1} reducedMotion={reducedMotion} /><Text style={[styles.statLabel, compact && styles.statLabelCompact]}>welcoming clinic in Mapusa</Text></View>
          </View>
        </View>
      </ScrollReveal>

      <ScrollReveal scrollY={scrollY} reducedMotion={reducedMotion}>
        <View style={[styles.testimonialSection, styles.container, compact && styles.testimonialSectionCompact]}>
          <View style={[styles.testimonialQuote, compact && styles.testimonialQuoteCompact]}>
            <View style={styles.quoteMark}><Heart size={20} color="#0D776D" fill="#0D776D" /></View>
            <Text style={styles.quoteTitle}>“Care should feel personal.”</Text>
            <Text style={styles.quoteCopy}>A gentle welcome. Clear answers. A team that cares for your whole family — that’s the experience we hope to offer, every time.</Text>
            <Text style={styles.quoteAttribution}>THE VATSALYA APPROACH</Text>
          </View>
          <View style={[styles.testimonialSide, compact && styles.testimonialSideCompact]}>
            <Text style={styles.eyebrow}>A FAMILY-FIRST CLINIC</Text>
            <Text style={styles.testimonialTitle}>You’re never just another appointment.</Text>
            <Text style={styles.body}>We know every family arrives with their own questions and story. We’re here to listen, guide and care with you.</Text>
            <AppButton variant="outline" onPress={() => router.push('/contact')}>Talk to our team</AppButton>
          </View>
        </View>
      </ScrollReveal>

      <ScrollReveal scrollY={scrollY} reducedMotion={reducedMotion}>
        <View style={[styles.faqSection, compact && styles.faqSectionCompact]}>
          <View style={[styles.faqInner, styles.container, compact && styles.faqInnerCompact]}>
            <View style={[styles.faqIntro, compact && styles.faqIntroCompact]}>
              <Text style={styles.eyebrow}>HERE TO HELP</Text>
              <Text style={styles.sectionTitle}>A few things to know before you visit.</Text>
              <Text style={styles.body}>Need something else? Our clinic team is happy to help.</Text>
              <Pressable onPress={() => router.push('/contact')} style={styles.textAction}>
                <Text style={styles.textActionLabel}>Contact the clinic</Text><ArrowRight size={15} color="#0D776D" />
              </Pressable>
            </View>
            <View style={[styles.faqList, compact && styles.faqListCompact]}>
              {[
                ['How do I book an appointment?', 'Book online using our appointment page, or call the clinic at +91 98344 60085. Appointments are recommended.'],
                ['What care is available at Vatsalya?', 'Our clinic brings together women’s health, obstetrics and gynaecology, paediatrics, newborn care, vaccination guidance and lactation support.'],
                ['Where is the clinic located?', 'Office 10, Third Floor, Buildmore Business Park, Ximer, near Navtara, Khorlim, Mapusa, Goa 403507.'],
                ['When is the clinic open?', 'We welcome patients Monday to Saturday, with morning and evening sessions. Please see the clinic hours below; Sunday is closed.'],
              ].map(([question, answer], index) => {
                const isOpen = openQuestion === index;
                return (
                  <View key={question} style={styles.faqItem}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                      onPress={() => setOpenQuestion(isOpen ? null : index)}
                      style={styles.faqQuestion}
                    >
                      <Text style={styles.faqQuestionText}>{question}</Text>
                      <ChevronDown size={18} color="#0D776D" style={isOpen ? styles.faqChevronOpen : undefined} />
                    </Pressable>
                    {isOpen ? <Text style={styles.faqAnswer}>{answer}</Text> : null}
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      </ScrollReveal>

      <ScrollReveal scrollY={scrollY} reducedMotion={reducedMotion}>
        <View style={[styles.hoursSection, compact && styles.hoursSectionCompact]}>
          <View style={[styles.hoursInner, styles.container, compact && styles.hoursInnerCompact]}>
            <View style={[styles.hoursIntro, compact && styles.hoursIntroCompact]}>
              <Text style={[styles.eyebrow, styles.eyebrowLight]}>PLAN YOUR VISIT</Text>
              <Text style={[styles.sectionTitle, styles.textLight]}>We’ll be glad to see you.</Text>
              <Text style={[styles.body, styles.bodyLight]}>Appointments are recommended. Please call if you need help choosing a time.</Text>
              <Pressable onPress={() => void openClinicLink(`tel:${clinicPhone.replace(/[^\d+]/g, '')}`)} style={styles.hoursPhone} accessibilityRole="link">
                <Phone size={16} color={theme.color.white} />
                <Text style={styles.hoursPhoneText}>{clinicPhone}</Text>
              </Pressable>
              <AppButton variant="light" onPress={() => router.push('/book')}>Book your visit</AppButton>
            </View>
            <View style={[styles.hoursCard, compact && styles.hoursCardCompact]}>
              <View style={styles.hoursCardTitle}>
                <Clock3 size={18} color="#0D776D" />
                <Text style={styles.hoursTitle}>Clinic hours</Text>
              </View>
              {weeklyHours.map((entry) => (
                <View key={entry.day} style={styles.hoursRow}>
                  <Text style={styles.hoursDay}>{entry.day}</Text>
                  <Text style={entry.hours === 'Closed' ? styles.hoursClosed : styles.hoursValue}>{entry.hours}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollReveal>

      <ScrollReveal scrollY={scrollY} reducedMotion={reducedMotion}>
        <View style={[styles.contactSection, styles.container, compact && styles.contactSectionCompact]}>
          <View style={[styles.contactCopy, compact && styles.contactCopyCompact]}>
            <Text style={styles.eyebrow}>WE’RE EASY TO FIND</Text>
            <Text style={styles.contactTitle}>A caring clinic, right here in Mapusa.</Text>
          </View>
          <View style={[styles.contactDetails, compact && styles.contactDetailsCompact]}>
            <MapPin size={18} color="#0D776D" />
            <Text style={styles.contactAddress}>{clinicAddress}</Text>
            <Pressable onPress={() => void openClinicLink(clinicMapUrl)} accessibilityRole="link">
              <Text style={styles.directions}>Get directions</Text>
            </Pressable>
          </View>
        </View>
      </ScrollReveal>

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
      </Animated.ScrollView>
    </>
  );
}

function CareCard({ icon, title, copy }: { icon: 'heart' | 'baby' | 'shield' | 'sparkles'; title: string; copy: string }) {
  const Icon = icon === 'heart' ? HeartPulse : icon === 'baby' ? Baby : icon === 'shield' ? ShieldPlus : Sparkles;
  const warmTone = icon === 'heart' || icon === 'sparkles';
  const tone = warmTone ? '#0D776D' : '#137F74';
  return (
    <View style={styles.serviceCard}>
      <View style={[styles.serviceIcon, { backgroundColor: warmTone ? '#E4F3F1' : '#EAF5F4' }]}>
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
  const weeklyHours = clinicWeeklyHours(clinic);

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
                  <Text style={entry.hours === 'Closed' ? styles.hoursClosed : styles.hoursValue}>{entry.hours}</Text>
                </View>
              ))}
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
        <Text style={styles.footerCopyright}>
          {clinicBrand.id === 'dr-tanvi'
            ? `${clinicBrand.clinicName} · Goa`
            : 'Vatsalya Mother and Child Care Clinic · Mapusa, Goa'}
        </Text>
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
  const [specialty, setSpecialty] = useState<ClinicSpecialty>(
    clinicBrand.appointmentSpecialties[0]?.value ?? 'gynecologist',
  );
  const [service, setService] = useState<AppointmentServiceCode>('OPD');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const slotRequestId = useRef(0);

  const clinics = context.clinics.length > 0 ? context.clinics : [defaultClinic];
  const clinic = clinics.find((item) => item.slug === clinicSlug) ?? clinics[0] ?? null;

  const loadSlots = useCallback(async () => {
    if (!bookingReady) {
      setSlotsError('Online booking is being connected. Please call the clinic to arrange your visit.');
      return;
    }
    if (!clinic || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setSlotsError('Choose a clinic and a valid date (YYYY-MM-DD).');
      return;
    }
    const requestId = ++slotRequestId.current;
    setSlotsLoading(true);
    setSlotsError(null);
    setSlots([]);
    setSelectedSlot(null);
    try {
      const response = await apiGet<{ slots: PublicSlot[] }>('public-appointment-slots', {
        clinic: clinic.slug,
        date,
        tenant_slug: clinicBrand.tenantSlug,
      });
      if (requestId !== slotRequestId.current) return;
      setSlots(response.slots);
      if (response.slots.length === 0) setSlotsError('No appointment times are available on this date.');
    } catch (loadError) {
      if (requestId !== slotRequestId.current) return;
      setSlotsError(loadError instanceof Error ? loadError.message : 'Appointment times could not be loaded.');
    } finally {
      if (requestId === slotRequestId.current) setSlotsLoading(false);
    }
  }, [bookingReady, clinic, date]);

  useEffect(() => {
    if (!bookingReady || !clinic || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    void Promise.resolve().then(loadSlots);
  }, [bookingReady, clinic, date, loadSlots]);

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
        tenant_slug: clinicBrand.tenantSlug,
        clinic_slug: clinic.slug,
        service_type: service,
        specialty,
        appointment_at: new Date(`${selectedSlot.appointment_at.replace(' ', 'T')}Z`).toISOString(),
        patient_name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        relationship: 'self',
        consent,
      }, { tenant_slug: clinicBrand.tenantSlug });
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
      <Head>
        <title>
          {clinicBrand.id === 'dr-tanvi'
            ? "Book an appointment | Dr. Tanvi's Eye Care"
            : 'Book an appointment | Vatsalya Clinic'}
        </title>
        <meta
          name="description"
          content={`Request an appointment at ${clinicBrand.clinicName}.`}
        />
      </Head>
      <HomeHeader compact={compact} />
      <View style={[styles.bookingLayout, styles.container, compact && styles.bookingLayoutCompact]}>
        <View style={[styles.bookingColumn, compact && styles.bookingColumnCompact]}>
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
                    {slot.start}–{slot.end}{slot.available === 0 ? ' · Full' : ` · ${slot.available} left`}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Text style={styles.label}>Choose a specialty</Text>
          <View style={styles.serviceChoices}>
            {clinicBrand.appointmentSpecialties.map(({ value, label, description }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: specialty === value }}
                key={value}
                onPress={() => setSpecialty(value)}
                style={[styles.serviceChoice, specialty === value && styles.serviceChoiceActive]}
              >
                <Text style={[styles.serviceChoiceText, specialty === value && styles.serviceChoiceTextActive]}>{label}</Text>
                <Text style={[styles.choiceDetail, specialty === value && styles.choiceDetailActive]}>{description}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Service</Text>
          <View style={styles.serviceChoices}>
            {clinicBrand.appointmentServices.map(({ value, label }) => (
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
              I agree that {clinicBrand.clinicName} may use these details to arrange and manage this appointment.
            </Text>
          </Pressable>
          {!selectedSlot && bookingReady && !slotsLoading ? (
            <Text style={styles.small}>Select an available time above to continue. You can still press the button for a reminder.</Text>
          ) : null}
          <AppButton onPress={() => void submitBooking()} disabled={!bookingReady || busy}>
            {busy ? 'Booking…' : selectedSlot ? 'Confirm appointment' : 'Continue booking'}
          </AppButton>
          <Text style={styles.small}>
            Please do not include symptoms or medical details here. For urgent concerns, contact local emergency services.
          </Text>
        </View>
        {clinic ? (
          <Card style={styles.summaryCard}>
            <ClinicMark />
            <Text style={styles.eyebrow}>
              {(clinicBrand.locations.find((location) => location.slug === clinic.slug)?.shortName
                ?? primaryLocation?.shortName
                ?? 'YOUR CLINIC').toUpperCase()}
            </Text>
            <Text style={styles.clinicName}>{clinic.name}</Text>
            <Text style={styles.body}>{clinic.address || clinicAddress}</Text>
            <Text style={styles.schedule}>{scheduleWeekLines(clinic.schedules).join('\n')}</Text>
            <Text style={styles.body}>
              {clinic.slot_duration_minutes ?? 30}-minute slots · {clinic.appointments_per_slot ?? 2} appointments per slot
            </Text>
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
  page: { flex: 1, backgroundColor: '#FFFFFF' },
  homeContent: { paddingBottom: 0 },
  bookingContent: { paddingBottom: 0 },
  centered: { flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28, backgroundColor: theme.color.paper },
  container: { width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 26 },
  topAccent: { height: 5, backgroundColor: theme.color.coral },
  reveal: { width: '100%' },
  homePage: { backgroundColor: '#F8FAFA' },
  headerShell: { width: '100%', zIndex: 10, position: 'relative', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E6ECEC' },
  header: { minHeight: 74, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingHorizontal: 26 },
  headerCompact: { minHeight: 66, paddingHorizontal: 18 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  headerLink: { color: '#29444F', fontSize: 12, fontWeight: '600', paddingVertical: 9, textDecorationLine: 'none' },
  headerBookButton: { minHeight: 42, borderRadius: 24, paddingHorizontal: 20, backgroundColor: '#0D7169', shadowColor: '#0D7169', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.18, shadowRadius: 12, elevation: 3 },
  mobileMenuButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: '#D2E2E0', backgroundColor: '#FFFFFF' },
  mobileNavMenu: { position: 'absolute', top: 62, left: 18, right: 18, zIndex: 20, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: '#DCE8E7', backgroundColor: '#FFFFFF', shadowColor: '#173846', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.12, shadowRadius: 22, elevation: 5 },
  mobileNavLink: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#E7EEEE' },
  mobileNavText: { color: '#23434D', fontSize: 13, fontWeight: '700' },
  mobileNavBookButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 10, marginBottom: 6, borderRadius: 24, backgroundColor: '#0D7169' },
  mobileNavBookText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandLockupCompact: { gap: 7 },
  mark: { width: 43, height: 43, borderRadius: 22, borderWidth: 1, borderColor: '#D2E2E0', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  markCompact: { width: 36, height: 36, borderRadius: 18 },
  markInverse: { borderColor: 'rgba(255,255,255,0.65)', backgroundColor: 'rgba(255,255,255,0.12)' },
  markDot: { position: 'absolute', top: 5, right: 4, width: 8, height: 8, borderRadius: 5, backgroundColor: '#E87580' },
  markDotCompact: { top: 4, right: 3, width: 7, height: 7 },
  brandTextWrap: { gap: 1 },
  brand: { color: '#163744', fontFamily: 'Georgia', fontSize: 19, fontWeight: '700', letterSpacing: 0.1 },
  brandCompact: { fontSize: 16 },
  brandLight: { color: theme.color.white },
  brandCaption: { color: '#24736F', fontSize: 8, fontWeight: '800', letterSpacing: 1.2 },
  brandCaptionCompact: { fontSize: 7, letterSpacing: 0.7 },
  brandCaptionLight: { color: theme.color.mintDark },
  heroFrame: { position: 'relative', width: '100%', minHeight: 635, justifyContent: 'center', overflow: 'hidden', backgroundColor: '#F4F7F6' },
  heroFrameCompact: { minHeight: 0 },
  heroBackdropShade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden', backgroundColor: '#F4F7F6' },
  heroGlow: { position: 'absolute', top: -105, left: '38%', width: 580, height: 580, borderRadius: 290, backgroundColor: 'rgba(13,113,105,0.07)' },
  heroWaveBack: { position: 'absolute', bottom: -155, left: -100, width: '135%', height: 285, borderTopLeftRadius: 440, borderTopRightRadius: 560, backgroundColor: 'rgba(13,113,105,0.045)', transform: [{ rotate: '-8deg' }] },
  heroWaveFront: { position: 'absolute', bottom: -215, left: -150, width: '140%', height: 310, borderTopLeftRadius: 500, borderTopRightRadius: 520, backgroundColor: 'rgba(255,255,255,0.55)', transform: [{ rotate: '5deg' }] },
  heroOrb: { position: 'absolute', top: 78, left: '43%', width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(13,113,105,0.055)' },
  hero: { zIndex: 1, width: '100%', maxWidth: 1180, minHeight: 635, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 58, paddingTop: 62, paddingBottom: 65, paddingHorizontal: 32 },
  heroCompact: { minHeight: 0, flexDirection: 'column', alignItems: 'stretch', gap: 30, paddingTop: 43, paddingBottom: 34, paddingHorizontal: 22 },
  heroCopy: { flex: 1, minWidth: 0, gap: 19, paddingVertical: 10 },
  heroCopyCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  welcomePill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 9, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: '#C8DEDA', backgroundColor: 'rgba(255,255,255,0.72)' },
  welcomeText: { color: '#286A66', fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  heroTitle: { maxWidth: 620, color: '#153744', fontFamily: 'Georgia', fontSize: 69, lineHeight: 75, fontWeight: '500', letterSpacing: -1.8 },
  heroTitleAccent: { color: '#0D7169', fontStyle: 'italic' },
  heroTitleCompact: { fontSize: 45, lineHeight: 50, letterSpacing: -1.2 },
  heroBody: { maxWidth: 480, color: '#526872', fontSize: 15, lineHeight: 25 },
  heroActions: { flexDirection: 'row', alignItems: 'center', gap: 13, flexWrap: 'wrap', marginTop: 2 },
  heroActionsCompact: { alignItems: 'flex-start', flexDirection: 'column', gap: 10 },
  heroBookButton: { minHeight: 50, paddingHorizontal: 22, borderRadius: 26, backgroundColor: '#0D7169', shadowColor: '#0D7169', shadowOffset: { width: 0, height: 7 }, shadowOpacity: 0.2, shadowRadius: 15, elevation: 4 },
  callLink: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1, borderColor: '#AFCBC7', backgroundColor: 'rgba(255,255,255,0.72)' },
  callLinkText: { color: '#24515A', fontSize: 13, fontWeight: '700' },
  heroLocation: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 2 },
  heroLocationText: { color: '#4C6E72', fontSize: 11, fontWeight: '600' },
  heroProof: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 10, marginTop: 7, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: '#D3E5E2', backgroundColor: 'rgba(255,255,255,0.66)' },
  proofFaces: { flexDirection: 'row', alignItems: 'center' },
  proofFace: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: '#EFF8F6' },
  proofFaceSecond: { marginLeft: -7, backgroundColor: '#E5F2F0' },
  proofCopy: { color: '#29444F', fontSize: 11, fontWeight: '700' },
  heroPhotoWrap: { position: 'relative', width: '42%', flexShrink: 0, maxWidth: 480, minHeight: 520, aspectRatio: 0.83, borderRadius: 18, overflow: 'visible', backgroundColor: 'transparent' },
  heroPhotoWrapCompact: { width: '100%', maxWidth: 480, minHeight: 0, aspectRatio: 0.78, alignSelf: 'flex-start', borderRadius: 18, overflow: 'visible' },
  heroPhoto: { width: '100%', height: '100%', minHeight: 310, borderRadius: 18 },
  photoBadge: { position: 'absolute', left: 12, right: 12, bottom: 12, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 13, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.92)', shadowColor: '#173846', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 2 },
  photoBadgeIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0D7169' },
  photoBadgeCopy: { flex: 1, gap: 3 },
  photoBadgeText: { color: '#173846', fontFamily: 'Georgia', fontSize: 14, fontWeight: '700' },
  photoBadgeSubtext: { color: '#60777D', fontSize: 10, fontWeight: '600' },
  floatingCareCard: { position: 'absolute', top: 24, left: -29, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: '#DCE8E7', backgroundColor: 'rgba(255,255,255,0.94)', shadowColor: '#173846', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.14, shadowRadius: 22, elevation: 5 },
  floatingCareIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#E7F4F2' },
  floatingCareTitle: { color: '#173846', fontSize: 12, fontWeight: '800' },
  floatingCareCopy: { maxWidth: 185, color: '#60777D', fontSize: 9, marginTop: 4 },
  trustStrip: { minHeight: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 16, maxWidth: 1180, borderBottomWidth: 1, borderBottomColor: '#E5ECEB' },
  trustStripCompact: { minHeight: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 13, paddingTop: 22, paddingBottom: 22, paddingHorizontal: 22 },
  trustItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  trustText: { color: '#4C626A', fontSize: 12, fontWeight: '700' },
  trustDivider: { width: 1, height: 25, backgroundColor: '#DDE8E7' },
  section: { paddingTop: 90, paddingBottom: 88, gap: 33 },
  sectionCompact: { paddingTop: 64, paddingBottom: 62, paddingHorizontal: 22, gap: 25 },
  sectionHeading: { maxWidth: 650, gap: 13 },
  eyebrow: { color: '#0D776D', fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  eyebrowLight: { color: '#B9E3DD' },
  sectionTitle: { color: '#173846', fontFamily: 'Georgia', fontSize: 39, lineHeight: 47, fontWeight: '500', letterSpacing: -0.7 },
  textLight: { color: theme.color.white },
  body: { color: '#5C6E75', fontSize: 14, lineHeight: 23 },
  bodyLight: { color: 'rgba(255,255,255,0.78)' },
  serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  serviceGridCompact: { flexDirection: 'column', gap: 12 },
  serviceCard: { flex: 1, minWidth: 235, gap: 12, padding: 23, borderRadius: 12, borderWidth: 1, borderColor: '#E2EAEA', backgroundColor: '#FFFFFF', shadowColor: '#173846', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.045, shadowRadius: 18, elevation: 2 },
  serviceIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  serviceTitle: { color: '#23434D', fontFamily: 'Georgia', fontSize: 18, fontWeight: '700' },
  serviceCopy: { color: '#62747B', fontSize: 12, lineHeight: 20 },
  whySection: { paddingTop: 76, paddingBottom: 77, backgroundColor: '#F1F6F5' },
  whySectionCompact: { paddingTop: 57, paddingBottom: 57 },
  whyInner: { flexDirection: 'row', alignItems: 'center', gap: 76 },
  whyInnerCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 32 },
  whyCopy: { flex: 1, gap: 17 },
  whyCopyCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  whyTitle: { maxWidth: 470, color: '#173846', fontFamily: 'Georgia', fontSize: 39, lineHeight: 47, fontWeight: '500', letterSpacing: -0.6 },
  whyPoints: { flex: 1, gap: 20 },
  whyPointsCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  whyPoint: { flexDirection: 'row', alignItems: 'flex-start', gap: 15 },
  whyIcon: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#E3F2EF' },
  whyIconCoral: { backgroundColor: '#F8ECEE' },
  whyPointCopy: { flex: 1, gap: 5, paddingTop: 2 },
  whyPointTitle: { color: '#23434D', fontSize: 13, fontWeight: '800' },
  whyPointText: { color: '#62747B', fontSize: 12, lineHeight: 19 },
  doctorsSection: { paddingTop: 78, paddingBottom: 75, backgroundColor: '#0B5E59' },
  doctorsSectionCompact: { paddingTop: 57, paddingBottom: 50 },
  doctorsInner: { gap: 30 },
  doctorGrid: { flexDirection: 'row', gap: 16 },
  doctorGridCompact: { flexDirection: 'column' },
  doctorCard: { flex: 1, minWidth: 0, padding: 25, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'rgba(255,255,255,0.07)' },
  doctorCardCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', padding: 19 },
  doctorMark: { width: 43, height: 43, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.13)', marginBottom: 19 },
  doctorName: { color: theme.color.white, fontFamily: 'Georgia', fontSize: 23, lineHeight: 29, fontWeight: '700' },
  doctorSpecialty: { color: '#B9E3DD', fontSize: 12, fontWeight: '800', marginTop: 8 },
  doctorCredentials: { color: 'rgba(255,255,255,0.72)', fontSize: 11, marginTop: 6 },
  doctorRule: { height: 1, backgroundColor: 'rgba(248,246,236,0.2)', marginVertical: 15 },
  doctorNote: { color: 'rgba(255,255,255,0.82)', fontSize: 12, lineHeight: 20 },
  teamCaption: { color: 'rgba(255,255,255,0.62)', fontSize: 10 },
  clinicStory: { flexDirection: 'row', alignItems: 'center', gap: 52 },
  clinicStoryCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 25 },
  storyPhotoWrap: { flex: 1, minHeight: 375, borderRadius: 16, overflow: 'hidden', backgroundColor: '#EDF2F2' },
  storyPhotoWrapCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minHeight: 260, borderRadius: 16 },
  storyPhoto: { width: '100%', height: '100%', minHeight: 260 },
  storyCopy: { flex: 1, gap: 17 },
  storyCopyCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  storyTitle: { color: '#173846', fontFamily: 'Georgia', fontSize: 36, lineHeight: 44, fontWeight: '500' },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingTop: 6 },
  textActionLabel: { color: '#0D776D', fontSize: 12, fontWeight: '800' },
  statsStrip: { paddingTop: 30, paddingBottom: 30, backgroundColor: '#EDF5F4' },
  statsStripCompact: { paddingTop: 25, paddingBottom: 25 },
  statsInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', gap: 18 },
  statsInnerCompact: { flexDirection: 'column', alignItems: 'flex-start', gap: 18 },
  statItem: { flex: 1, alignItems: 'center', gap: 5 },
  statItemCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', flexDirection: 'row', alignItems: 'center', gap: 15 },
  statValue: { color: '#0D7169', fontFamily: 'Georgia', fontSize: 34, lineHeight: 39, fontWeight: '700' },
  statLabel: { color: '#4C626A', fontSize: 11, fontWeight: '700', textAlign: 'center' },
  statLabelCompact: { flex: 1, textAlign: 'left' },
  statDivider: { width: 1, height: 45, backgroundColor: '#D6E4E2' },
  statDividerCompact: { display: 'none' },
  testimonialSection: { flexDirection: 'row', alignItems: 'center', gap: 72, paddingTop: 88, paddingBottom: 88 },
  testimonialSectionCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 34, paddingTop: 62, paddingBottom: 62 },
  testimonialQuote: { flex: 1, gap: 16, padding: 30, borderRadius: 12, backgroundColor: '#F1F6F5' },
  testimonialQuoteCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', padding: 23 },
  quoteMark: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: '#E3F2EF' },
  quoteTitle: { color: '#23434D', fontFamily: 'Georgia', fontSize: 28, lineHeight: 36, fontWeight: '500' },
  quoteCopy: { color: '#5C6E75', fontSize: 13, lineHeight: 22 },
  quoteAttribution: { color: '#0D776D', fontSize: 9, fontWeight: '900', letterSpacing: 1.3, marginTop: 4 },
  testimonialSide: { flex: 1, alignItems: 'flex-start', gap: 17 },
  testimonialSideCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  testimonialTitle: { color: '#173846', fontFamily: 'Georgia', fontSize: 34, lineHeight: 42, fontWeight: '500' },
  faqSection: { paddingTop: 82, paddingBottom: 84, backgroundColor: '#F7F9F9' },
  faqSectionCompact: { paddingTop: 58, paddingBottom: 60 },
  faqInner: { flexDirection: 'row', alignItems: 'flex-start', gap: 75 },
  faqInnerCompact: { flexDirection: 'column', gap: 30 },
  faqIntro: { flex: 0.85, gap: 16 },
  faqIntroCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', gap: 16 },
  faqList: { flex: 1.15, gap: 0 },
  faqListCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  faqItem: { paddingVertical: 17, borderBottomWidth: 1, borderBottomColor: '#E2EAEA' },
  faqQuestion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 15 },
  faqQuestionText: { flex: 1, color: '#23434D', fontSize: 14, fontWeight: '800', lineHeight: 21 },
  faqChevronOpen: { transform: [{ rotate: '180deg' }] },
  faqAnswer: { color: '#5C6E75', fontSize: 12, lineHeight: 20, paddingTop: 11, paddingRight: 20 },
  hoursSection: { paddingTop: 72, paddingBottom: 72, backgroundColor: '#0B5E59' },
  hoursSectionCompact: { paddingTop: 52, paddingBottom: 52 },
  hoursInner: { flexDirection: 'row', alignItems: 'center', gap: 54 },
  hoursInnerCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 28 },
  hoursIntro: { flex: 1, alignItems: 'flex-start', gap: 15 },
  hoursIntroCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  hoursPhone: { flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'flex-start', paddingVertical: 9, paddingHorizontal: 13, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.13)' },
  hoursPhoneText: { color: theme.color.white, fontSize: 13, fontWeight: '800' },
  hoursCard: { flex: 1.15, gap: 12, padding: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },
  hoursCardCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', padding: 17 },
  hoursCardTitle: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 3 },
  hoursTitle: { color: '#173846', fontFamily: 'Georgia', fontSize: 18, fontWeight: '700' },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  hoursDay: { color: '#23434D', fontSize: 11, fontWeight: '800' },
  hoursValue: { color: '#5C6E75', fontSize: 10, textAlign: 'right', flexShrink: 1 },
  hoursClosed: { color: theme.color.coral, fontSize: 10, fontWeight: '700' },
  contactSection: { minHeight: 220, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 32, paddingTop: 57, paddingBottom: 57 },
  contactSectionCompact: { minHeight: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 20, paddingHorizontal: 22 },
  contactCopy: { flex: 1, gap: 12 },
  contactCopyCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  contactTitle: { color: '#173846', fontFamily: 'Georgia', fontSize: 29, lineHeight: 37, fontWeight: '500' },
  contactDetails: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 },
  contactDetailsCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  contactAddress: { flex: 1, minWidth: 175, color: '#5C6E75', fontSize: 12, lineHeight: 20 },
  directions: { color: '#0D776D', fontSize: 12, fontWeight: '800', paddingVertical: 4 },
  footer: { paddingTop: 35, paddingBottom: 35, backgroundColor: '#173846' },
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
  bookingColumnCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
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
