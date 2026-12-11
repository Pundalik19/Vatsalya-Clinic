import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

function printWebDocument(html: string, title: string) {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Printing is not available in this browser.'));
  }

  return new Promise<void>((resolve, reject) => {
    const frame = document.createElement('iframe');
    let completed = false;
    const removeFrame = () => {
      frame.contentWindow?.removeEventListener('afterprint', removeFrame);
      frame.remove();
    };
    const timeout = window.setTimeout(() => {
      if (completed) return;
      completed = true;
      removeFrame();
      reject(new Error('The PDF print view could not be opened.'));
    }, 10000);

    frame.setAttribute('aria-hidden', 'true');
    frame.title = title;
    frame.style.position = 'fixed';
    frame.style.width = '1px';
    frame.style.height = '1px';
    frame.style.left = '-10000px';
    frame.style.top = '0';
    frame.style.border = '0';
    frame.onload = () => {
      try {
        const printWindow = frame.contentWindow;
        if (!printWindow) throw new Error('The PDF print view could not be opened.');
        printWindow.addEventListener('afterprint', removeFrame, { once: true });
        printWindow.focus();
        printWindow.print();
        completed = true;
        window.clearTimeout(timeout);
        window.setTimeout(removeFrame, 60000);
        resolve();
      } catch (printError) {
        if (completed) return;
        completed = true;
        window.clearTimeout(timeout);
        removeFrame();
        reject(printError instanceof Error ? printError : new Error('Could not print this document.'));
      }
    };
    frame.onerror = () => {
      if (completed) return;
      completed = true;
      window.clearTimeout(timeout);
      removeFrame();
      reject(new Error('The PDF print view could not be loaded.'));
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

export async function printHtmlDocument(html: string, title: string) {
  if (Platform.OS === 'web') {
    await printWebDocument(html, title);
    return;
  }

  const pdf = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('The PDF was created, but file sharing is not available on this device.');
  }
  await Sharing.shareAsync(pdf.uri, {
    mimeType: 'application/pdf',
    dialogTitle: title,
    UTI: 'com.adobe.pdf',
  });
}
