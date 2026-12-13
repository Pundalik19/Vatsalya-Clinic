import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { apiGet, apiPost } from '@/lib/api';
import { formatDateTimeDisplay } from '@/lib/dates';

type Reply = { id: string; message: string; author_name: string; created_at: string };
type Message = { id: string; full_name: string; email: string | null; message: string; created_at: string; replies: Reply[] };
export default function ContactMessagesScreen() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setMessages((await apiGet<{ messages: Message[] }>('contact-messages')).messages); }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Could not load messages.'); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);
  const sendReply = async (item: Message) => {
    const message = (replyDrafts[item.id] ?? '').trim();
    if (!message) return;
    setSendingId(item.id);
    setError(null);
    try {
      await apiPost('contact-message-replies', { contact_message_id: item.id, message });
      setReplyDrafts((current) => ({ ...current, [item.id]: '' }));
      await load();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Could not send this reply.');
    } finally {
      setSendingId(null);
    }
  };
  return <StaffArea active="Contact messages" title="Contact messages"><View style={styles.content}>
    {error ? <Notice tone="error">{error}</Notice> : null}
    {messages.length === 0 ? <Text style={styles.muted}>No contact messages yet.</Text> : messages.map((item) => <Card key={item.id} style={styles.card}>
      <Text style={styles.name}>{item.full_name}</Text>
      <Text style={styles.meta}>{item.email || 'No email provided'} · {formatDateTimeDisplay(item.created_at)}</Text>
      <Text style={styles.message}>{item.message}</Text>
      {item.replies.map((reply) => <View key={reply.id} style={styles.replyBox}>
        <Text style={styles.replyMeta}>{reply.author_name} · {formatDateTimeDisplay(reply.created_at)}</Text>
        <Text style={styles.replyMessage}>{reply.message}</Text>
      </View>)}
      <Field
        label="Reply through the website"
        value={replyDrafts[item.id] ?? ''}
        onChangeText={(value) => setReplyDrafts((current) => ({ ...current, [item.id]: value }))}
        placeholder="Write a response for this contact conversation"
        multiline
      />
      <AppButton compact onPress={() => void sendReply(item)} disabled={sendingId === item.id || !(replyDrafts[item.id] ?? '').trim()}>
        {sendingId === item.id ? 'Sending…' : 'Send reply'}
      </AppButton>
    </Card>)}
  </View></StaffArea>;
}
const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 30 },
  card: { padding: 18, gap: 7 },
  name: { color: theme.color.ink, fontSize: 16, fontWeight: '800' },
  meta: { color: theme.color.muted, fontSize: 12 },
  message: { color: theme.color.inkSoft, fontSize: 14, lineHeight: 21 },
  replyBox: { backgroundColor: theme.color.mint, borderRadius: 12, padding: 12, gap: 4, marginTop: 4 },
  replyMeta: { color: theme.color.green, fontSize: 11, fontWeight: '800' },
  replyMessage: { color: theme.color.inkSoft, fontSize: 14, lineHeight: 21 },
  muted: { color: theme.color.muted, fontSize: 14 },
});
