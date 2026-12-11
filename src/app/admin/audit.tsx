import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Notice } from '@/components/ui';
import { apiGet } from '@/lib/api';
import { theme } from '@/constants/theme';

type AuditEvent = {
  id: string;
  actor_id: string;
  actor_name: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  changed_fields: string | string[];
  request_method: string;
  created_at: string;
};

function formatAuditTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return value;
  const utc = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? 0),
  );
  const local = new Date(utc + 330 * 60 * 1000).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 16)}`;
}

function describeAction(action: string) {
  const [resourceAction, verb] = action.split('.');
  const labels: Record<string, string> = {
    created: 'created',
    updated: 'edited',
    deleted: 'deleted',
    activated: 'reactivated access for',
    deactivated: 'disabled access for',
    permissions_updated: 'changed rights for',
    verified: 'verified',
    added: 'added',
    removed: 'removed',
  };
  return `${labels[verb] ?? verb ?? 'updated'} ${resourceAction.replace(/_/g, ' ')}`;
}

export default function ClinicAuditScreen() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastEventId = useRef<string | undefined>(undefined);

  const load = useCallback(async (append: boolean) => {
    const cursor = append ? lastEventId.current : undefined;
    if (append && cursor === undefined) return;
    setError(null);
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const response = await apiGet<{ events: AuditEvent[] }>('tenant-audit', {
        limit: 50,
        before_id: cursor,
      });
      setEvents((current) => {
        const next = append ? [...current, ...response.events] : response.events;
        lastEventId.current = next[next.length - 1]?.id;
        return next;
      });
      setHasMore(response.events.length === 50);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load clinic activity.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load(false);
    });
    return () => { active = false; };
  }, [load]);

  return (
    <StaffArea active="Activity log" title="User activity log">
      <View style={styles.content}>
        <Text style={styles.intro}>Review who created, edited, or deleted clinic records. Clinical details are not stored in this log.</Text>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {loading ? <Text style={styles.muted}>Loading clinic activity…</Text> : null}
        {!loading && events.length === 0 && !error ? <Notice>No activity has been recorded for this clinic yet.</Notice> : null}
        {events.map((event) => {
          let fields: string[] = [];
          try {
            const parsed: unknown = typeof event.changed_fields === 'string'
              ? JSON.parse(event.changed_fields)
              : event.changed_fields;
            if (Array.isArray(parsed)) fields = parsed.filter((field): field is string => typeof field === 'string');
          } catch {
            fields = [];
          }
          return (
            <Card key={event.id} style={styles.eventCard}>
              <View style={styles.eventHeader}>
                <Text style={styles.actor}>{event.actor_name || 'Clinic user'}</Text>
                <Text style={styles.date}>{formatAuditTime(event.created_at)}</Text>
              </View>
              <Text style={styles.action}>{describeAction(event.action)} · {event.resource_type.replace(/_/g, ' ')}</Text>
              {fields.length > 0 ? <Text style={styles.fields}>Fields: {fields.join(', ')}</Text> : null}
              <Text style={styles.method}>{event.request_method}</Text>
            </Card>
          );
        })}
        {hasMore ? (
          <AppButton onPress={() => void load(true)} disabled={loadingMore} variant="outline">
            {loadingMore ? 'Loading…' : 'Load older activity'}
          </AppButton>
        ) : null}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 24 },
  intro: { color: theme.color.muted, fontSize: 14, lineHeight: 21, marginBottom: 2 },
  muted: { color: theme.color.muted, fontSize: 14 },
  eventCard: { gap: 7, padding: 18 },
  eventHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  actor: { color: theme.color.ink, fontSize: 15, fontWeight: '700', flex: 1 },
  date: { color: theme.color.muted, fontSize: 12 },
  action: { color: theme.color.inkSoft, fontSize: 14, textTransform: 'capitalize' },
  fields: { color: theme.color.muted, fontSize: 12, lineHeight: 18 },
  method: { color: theme.color.muted, fontSize: 10, fontWeight: '700', alignSelf: 'flex-end' },
});
