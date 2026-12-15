import type Svg from 'react-native-svg';

export function qrCodeDataUri(qr: Svg | null) {
  if (!qr) {
    return Promise.reject(new Error('The QR code is not ready yet. Please try again.'));
  }
  return new Promise<string>((resolve) => {
    qr.toDataURL((data) => {
      resolve(data.startsWith('data:') ? data : `data:image/png;base64,${data}`);
    });
  });
}
