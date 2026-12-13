export type ClinicSpecialty = 'gynecologist' | 'pediatrician' | 'ophthalmologist';
export type AppointmentServiceCode = 'OPD' | 'ENDOSCOPY' | 'MINOR_S1' | 'MAJOR_S2';

export type ClinicBrandLocation = {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  address: string;
  phone: string;
  mapUrl: string;
  schedules: {
    day_of_week: number;
    opens_at: string;
    closes_at: string;
    is_active: boolean;
  }[];
};

type ClinicBrand = {
  id: 'vatsalya' | 'dr-tanvi';
  appName: string;
  appSlug: string;
  appScheme: string;
  tenantSlug: string;
  tenantName: string;
  clinicName: string;
  doctorName: string;
  doctorRole: string;
  credentials: string[];
  registration: string;
  experience: string;
  email: string;
  phone: string;
  serviceHeadline: string;
  serviceDescription: string;
  appointmentSpecialties: {
    value: ClinicSpecialty;
    label: string;
    description: string;
  }[];
  appointmentServices: {
    value: AppointmentServiceCode;
    label: string;
  }[];
  locations: ClinicBrandLocation[];
  colors: {
    ink: string;
    inkSoft: string;
    muted: string;
    paper: string;
    white: string;
    mint: string;
    mintDark: string;
    coral: string;
    coralSoft: string;
    gold: string;
    line: string;
    green: string;
    danger: string;
    navy: string;
    adminBackground: string;
  };
};

const vatsalya: ClinicBrand = {
  id: 'vatsalya',
  appName: 'Vatsalya Clinic',
  appSlug: 'vatsalya-clinic',
  appScheme: 'vatsalyaclinic',
  tenantSlug: 'vatsalya',
  tenantName: 'Vatsalya Mother and Child Care Clinic',
  clinicName: 'Vatsalya Mother and Child Care Clinic',
  doctorName: 'Vatsalya Clinic',
  doctorRole: 'Mother & child care',
  credentials: [],
  registration: '',
  experience: '',
  email: '',
  phone: '+91 98344 60085',
  serviceHeadline: 'Thoughtful care for women, newborns and growing families.',
  serviceDescription: 'Care for women, babies and families.',
  appointmentSpecialties: [
    { value: 'gynecologist', label: 'Gynaecology', description: 'Women’s health and maternity care' },
    { value: 'pediatrician', label: 'Paediatrics', description: 'Newborn, child and adolescent care' },
  ],
  appointmentServices: [
    { value: 'OPD', label: 'OPD' },
    { value: 'ENDOSCOPY', label: 'Endoscopy' },
    { value: 'MINOR_S1', label: 'Procedures' },
    { value: 'MAJOR_S2', label: 'Surgeries' },
  ],
  locations: [
    {
      id: 'vatsalya-mapusa',
      slug: 'vatsalya-mapusa',
      name: 'Vatsalya Mother and Child Care Clinic',
      shortName: 'Mapusa clinic',
      address: 'Office 10, Third Floor, Buildmore Business Park, Ximer, near Navtara, Khorlim, Mapusa, Goa 403507',
      phone: '+91 98344 60085',
      mapUrl: 'https://maps.google.com/?q=Office+10+Buildmore+Business+Park+Mapusa+Goa',
      schedules: [
        { day_of_week: 1, opens_at: '09:30', closes_at: '12:30', is_active: true },
        { day_of_week: 1, opens_at: '16:30', closes_at: '19:00', is_active: true },
        { day_of_week: 2, opens_at: '10:00', closes_at: '12:30', is_active: true },
        { day_of_week: 2, opens_at: '16:30', closes_at: '19:00', is_active: true },
        { day_of_week: 3, opens_at: '09:30', closes_at: '12:30', is_active: true },
        { day_of_week: 3, opens_at: '16:30', closes_at: '19:00', is_active: true },
        { day_of_week: 4, opens_at: '09:30', closes_at: '12:30', is_active: true },
        { day_of_week: 4, opens_at: '16:30', closes_at: '19:00', is_active: true },
        { day_of_week: 5, opens_at: '09:30', closes_at: '12:30', is_active: true },
        { day_of_week: 5, opens_at: '16:30', closes_at: '19:00', is_active: true },
        { day_of_week: 6, opens_at: '10:00', closes_at: '12:30', is_active: true },
        { day_of_week: 6, opens_at: '17:00', closes_at: '19:00', is_active: true },
        { day_of_week: 7, opens_at: '00:00', closes_at: '00:00', is_active: false },
      ],
    },
  ],
  colors: {
    ink: '#24352F',
    inkSoft: '#53645D',
    muted: '#7D8B84',
    paper: '#FAF7F0',
    white: '#FFFEFB',
    mint: '#E8F1EB',
    mintDark: '#C8D9CC',
    coral: '#AD496E',
    coralSoft: '#F8E8EF',
    gold: '#B58A4E',
    line: '#E7E1D6',
    green: '#17645B',
    danger: '#A73D53',
    navy: '#203E3A',
    adminBackground: '#F1F4EF',
  },
};

const drTanvi: ClinicBrand = {
  id: 'dr-tanvi',
  appName: 'DR.TANVIS_EYECARE',
  appSlug: 'dr-tanvis-eye-care',
  appScheme: 'drtanviseyecare',
  tenantSlug: 'dr-tanvis-eye-care',
  tenantName: 'DR.TANVIS_EYECARE',
  clinicName: "Dr. Tanvi's Eye Care",
  doctorName: 'Dr. Tanvi Poy Raiturkar',
  doctorRole: 'Ophthalmologist / Eye Surgeon',
  credentials: [
    'M.B.B.S., MS Ophthalmology',
    'DNB, FICO (UK), MRCS (Ed)',
    'Fellow of Medical Retina & Phacoemulsification',
  ],
  registration: 'GMC Reg. No. 3232',
  experience: '12 years of experience',
  email: 'drtanviseyecare@gmail.com',
  phone: '+91 75887 66467',
  serviceHeadline: 'Thoughtful eye care, centred around you.',
  serviceDescription: 'Ophthalmology consultations and eye-care services at two Goa locations.',
  appointmentSpecialties: [
    { value: 'ophthalmologist', label: 'Ophthalmology', description: 'Eye examination, consultation and follow-up' },
  ],
  appointmentServices: [
    { value: 'OPD', label: 'Eye consultation' },
    { value: 'MINOR_S1', label: 'Procedure consultation' },
    { value: 'MAJOR_S2', label: 'Surgical consultation' },
  ],
  locations: [
    {
      id: 'dr-tanvi-panaji',
      slug: 'dr-tanvi-panaji',
      name: "Dr. Tanvi's Eye Care",
      shortName: 'Panaji clinic',
      address: 'Shop No. 6, Gomes Building, opposite Delmon Hotel, Panaji, Goa',
      phone: '+91 75887 66467',
      mapUrl: 'https://maps.google.com/?q=Gomes+Building+opposite+Delmon+Hotel+Panaji+Goa',
      schedules: [
        { day_of_week: 1, opens_at: '15:00', closes_at: '18:30', is_active: true },
        { day_of_week: 2, opens_at: '10:00', closes_at: '13:00', is_active: true },
        { day_of_week: 2, opens_at: '15:00', closes_at: '18:30', is_active: true },
        { day_of_week: 3, opens_at: '15:00', closes_at: '18:30', is_active: true },
        { day_of_week: 4, opens_at: '10:00', closes_at: '13:00', is_active: true },
        { day_of_week: 4, opens_at: '15:00', closes_at: '18:30', is_active: true },
        { day_of_week: 5, opens_at: '15:00', closes_at: '18:30', is_active: true },
        { day_of_week: 6, opens_at: '10:00', closes_at: '13:00', is_active: true },
        { day_of_week: 6, opens_at: '15:00', closes_at: '18:30', is_active: true },
        { day_of_week: 7, opens_at: '00:00', closes_at: '00:00', is_active: false },
      ],
    },
    {
      id: 'healthway-hospital',
      slug: 'healthway-hospital',
      name: 'Healthway Hospital',
      shortName: 'Healthway Hospital',
      address: 'Plot No. 132/1 (Part), Ella Village, Kadamba Plateau, Goa Velha, Goa 403402',
      phone: '+91 96372 26467',
      mapUrl: 'https://maps.google.com/?q=Healthway+Hospitals+Kadamba+Plateau+Goa+Velha',
      schedules: [
        { day_of_week: 1, opens_at: '10:00', closes_at: '13:00', is_active: true },
        { day_of_week: 2, opens_at: '00:00', closes_at: '00:00', is_active: false },
        { day_of_week: 3, opens_at: '10:00', closes_at: '13:00', is_active: true },
        { day_of_week: 4, opens_at: '00:00', closes_at: '00:00', is_active: false },
        { day_of_week: 5, opens_at: '10:00', closes_at: '13:00', is_active: true },
        { day_of_week: 6, opens_at: '00:00', closes_at: '00:00', is_active: false },
        { day_of_week: 7, opens_at: '00:00', closes_at: '00:00', is_active: false },
      ],
    },
  ],
  colors: {
    ink: '#152A46',
    inkSoft: '#405570',
    muted: '#718198',
    paper: '#F5F8FC',
    white: '#FFFFFF',
    mint: '#E5F3F6',
    mintDark: '#C3E2EA',
    coral: '#CB6F57',
    coralSoft: '#FAECE8',
    gold: '#B88E53',
    line: '#DFE7F0',
    green: '#167E91',
    danger: '#A73D53',
    navy: '#123761',
    adminBackground: '#F0F5F8',
  },
};

const brandProfiles: Record<ClinicBrand['id'], ClinicBrand> = {
  vatsalya,
  'dr-tanvi': drTanvi,
};

const requestedBrand = process.env.EXPO_PUBLIC_CLINIC_BRAND?.trim() || 'vatsalya';
if (!(requestedBrand in brandProfiles)) {
  throw new Error(`Unknown clinic brand "${requestedBrand}". Use "vatsalya" or "dr-tanvi".`);
}

export const clinicBrand = brandProfiles[requestedBrand as ClinicBrand['id']];
