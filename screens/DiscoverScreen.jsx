// =============================================================================
// DiscoverScreen.jsx — the "Discover" tab. DYNAMIC: every event comes from
// Supabase and is shown in a 2-column grid. Tap a card to reveal its title,
// category, date and locality behind a dark semi-transparent overlay, plus
// two buttons:
//   bookmark  = Save it   (shows up in Profile -> My Saved Gimik)
//   checkmark = Join it   (counts toward "Trending" and your Events number)
// The "+" button in the header opens a form (CreateEventModal) that saves a
// new event to the database as the logged-in person.
//
// SEARCH + FILTER: the search box matches the event name or locality (type as
// you go), and the category chips narrow the grid to one event type. Both
// happen on the phone — no extra database request — because the full list is
// already loaded.
//
// Flow:  mount -> fetchEvents() + my saved/joined ids + categories -> grid
//        type / tap a chip -> grid narrows instantly (filteredEvents)
//        tap a button -> screen updates instantly -> database call (undone if it fails)
//        "+" -> form -> createEvent() -> onCreated -> reload -> new event appears
// =============================================================================
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ScrollView as ChipScrollView } from 'react-native-gesture-handler';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import CreateEventModal from '../components/CreateEventModal.jsx';
import Skeleton from '../components/Skeleton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchCategories, fetchEvents } from '../services/events';
import { fetchMyEventFlags, setJoined, setSaved } from '../services/account';
import { formatDate } from '../utils/date';

// A copy of a Set with `id` added (on = true) or removed (on = false).
// (State must be replaced with a NEW Set, not changed in place, or React
// wouldn't notice the change.)
function withToggled(set, id, on) {
  const copy = new Set(set);
  if (on) copy.add(id);
  else copy.delete(id);
  return copy;
}

// -----------------------------------------------------------------------
// EventCard — one grid cell. Its own component so render logic is cleanly
// separated from the FlatList's renderItem callback.
// -----------------------------------------------------------------------
function EventCard({ event, revealed, saved, joined, onPress, onToggleSaved, onToggleJoined }) {
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.9} onPress={onPress}>
      {/* Always render the image underneath */}
      <Image source={{ uri: event.image_url }} style={[styles.cardImage, StyleSheet.absoluteFill]} />

      {revealed && (
        <View style={styles.cardOverlay}>
          {event.category && <Text style={styles.cardTag}>{event.category.label}</Text>}
          <Text style={styles.cardTitle} numberOfLines={2}>
            {event.name}
          </Text>
          <Text style={styles.cardDate} numberOfLines={1}>
            {formatDate(event.event_date)}
          </Text>
          {event.location && (
            <Text style={styles.cardLocation} numberOfLines={1}>
              {event.location.name}
            </Text>
          )}

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.actionButton, saved && styles.actionButtonOn]}
              onPress={onToggleSaved}
              accessibilityLabel={saved ? 'Unsave event' : 'Save event'}
            >
              <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={16} color="#ffffff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionButton, joined && styles.actionButtonOn]}
              onPress={onToggleJoined}
              accessibilityLabel={joined ? 'Leave event' : 'Join event'}
            >
              <Ionicons
                name={joined ? 'checkmark-circle' : 'checkmark-circle-outline'}
                size={16}
                color="#ffffff"
              />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
}

export default function DiscoverScreen() {
  const { user } = useAuth();

  const [events, setEvents] = useState([]);
  const [savedIds, setSavedIds] = useState(new Set()); // ids of events I saved
  const [joinedIds, setJoinedIds] = useState(new Set()); // ids of events I joined
  const [loading, setLoading] = useState(true); // first load only
  const [refreshing, setRefreshing] = useState(false); // pull-to-refresh
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(''); // a save/join that didn't go through
  const [revealedId, setRevealedId] = useState(null); // which card is showing its details (one at a time)
  const [formVisible, setFormVisible] = useState(false);
  const [search, setSearch] = useState(''); // typed into the search box
  const [categories, setCategories] = useState([]); // event types for the chips
  const [categoryId, setCategoryId] = useState(null); // null = "All"

  // Fetches the events, my saved/joined ids and the categories together; on
  // failure keeps whatever was already on screen.
  const loadEvents = useCallback(async () => {
    try {
      setError(null);
      const [list, flags, types] = await Promise.all([
        fetchEvents(),
        fetchMyEventFlags(user.id),
        fetchCategories(),
      ]);
      setEvents(list);
      setSavedIds(flags.savedIds);
      setJoinedIds(flags.joinedIds);
      setCategories(types);
    } catch (e) {
      setError(e.message || 'Unknown error');
    }
  }, [user.id]);

  // What the grid actually shows: the search text and the chosen category
  // applied on top of the loaded list.
  const filteredEvents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return events.filter((event) => {
      if (categoryId && event.category?.id !== categoryId) return false;
      if (!term) return true;
      return (
        event.name.toLowerCase().includes(term) ||
        (event.location?.name ?? '').toLowerCase().includes(term)
      );
    });
  }, [events, search, categoryId]);

  const filtersActive = search.trim() !== '' || categoryId !== null;

  // Runs on mount AND each time the tab gains focus, so save/join changes made
  // in another tab (e.g. unsaving from Profile) are reflected here.
  useFocusEffect(
    useCallback(() => {
      loadEvents().finally(() => setLoading(false));
    }, [loadEvents])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadEvents();
    setRefreshing(false);
  };

  const handleRetry = () => {
    setLoading(true);
    loadEvents().finally(() => setLoading(false));
  };

  // Called by the form after a successful save
  const handleCreated = async () => {
    setFormVisible(false);
    await loadEvents();
  };

  // Save/unsave or join/leave one event. The button changes IMMEDIATELY (so
  // the app feels instant); then the database is told. If the database says
  // no (e.g. no internet), the change is undone and a message is shown.
  const toggle = async (ids, setIds, saveToDatabase, eventId) => {
    const turnOn = !ids.has(eventId);
    setActionError('');
    setIds((prev) => withToggled(prev, eventId, turnOn));
    try {
      await saveToDatabase(user.id, eventId, turnOn);
    } catch (e) {
      setIds((prev) => withToggled(prev, eventId, !turnOn));
      setActionError(e.message || 'Something went wrong. Please try again.');
    }
  };

  const renderBody = () => {
    if (loading) {
      return (
        <View style={styles.skeletonGrid}>
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <Skeleton key={key} width="48%" height={150} radius={16} style={styles.skeletonTile} />
          ))}
        </View>
      );
    }

    // Only show the full-screen error when there's nothing to show instead
    if (error && events.length === 0) {
      return (
        <View style={styles.centered}>
          <Ionicons name="cloud-offline-outline" size={44} color="#bbb" />
          <Text style={styles.stateTitle}>Couldn't load events</Text>
          <Text style={styles.stateText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <FlatList
        data={filteredEvents}
        keyExtractor={(event) => event.id}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        extraData={{ revealedId, savedIds, joinedIds }} // re-render the list when any of these change
        renderItem={({ item }) => (
          <EventCard
            event={item}
            revealed={revealedId === item.id}
            saved={savedIds.has(item.id)}
            joined={joinedIds.has(item.id)}
            // tap again on the open card to close it; tap another to switch
            onPress={() => setRevealedId((prev) => (prev === item.id ? null : item.id))}
            onToggleSaved={() => toggle(savedIds, setSavedIds, setSaved, item.id)}
            onToggleJoined={() => toggle(joinedIds, setJoinedIds, setJoined, item.id)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.centered}>
            <Ionicons
              name={filtersActive ? 'search-outline' : 'calendar-outline'}
              size={44}
              color="#bbb"
            />
            <Text style={styles.stateTitle}>
              {filtersActive ? 'No matching events' : 'No events yet'}
            </Text>
            <Text style={styles.stateText}>
              {filtersActive
                ? 'Try a different name, locality or category.'
                : 'Tap the + button to add the first one.'}
            </Text>
            {filtersActive && (
              <TouchableOpacity
                style={styles.retryButton}
                onPress={() => {
                  setSearch('');
                  setCategoryId(null);
                }}
              >
                <Text style={styles.retryText}>Clear filters</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />
    );
  };

  return (
    <View style={styles.container}>
      {/* Header is a sibling ABOVE the list (not inside it), so it stays put
          while the grid scrolls. The + button sits inline on the right. */}
      <View style={styles.header}>
        <Text style={styles.welcomeText}>Discover Events</Text>
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => setFormVisible(true)}
          accessibilityLabel="Add event"
        >
          <Ionicons name="add" size={24} color="#ffffff" />
        </TouchableOpacity>
      </View>

      {/* Search box — filters by event name or locality as you type */}
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color="#888" />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search events or localities"
          placeholderTextColor="#aaa"
          returnKeyType="search"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color="#bbb" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Category chips — one horizontal row, "All" first */}
      {categories.length > 0 && (
        <ChipScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          style={styles.chipScroll}
        >
          <TouchableOpacity
            style={[styles.chip, categoryId === null && styles.chipSelected]}
            onPress={() => setCategoryId(null)}
          >
            <Text style={[styles.chipText, categoryId === null && styles.chipTextSelected]}>
              All
            </Text>
          </TouchableOpacity>

          {categories.map((category) => {
            const selected = categoryId === category.id;
            return (
              <TouchableOpacity
                key={category.id}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() => setCategoryId(selected ? null : category.id)}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {category.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ChipScrollView>
      )}

      {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}

      {renderBody()}

      <CreateEventModal
        visible={formVisible}
        onClose={() => setFormVisible(false)}
        onCreated={handleCreated}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },

  // Title on the left, + button on the right, vertically centered together
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 40,
    paddingBottom: 16,
    backgroundColor: '#ffffff',
  },
  welcomeText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#05dd00',
  },
  addButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#05dd00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Search box under the title
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#F5F5F5',
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#333',
    paddingVertical: 0, // Android adds extra space otherwise
  },

  // Category chips
  chipScroll: {
    flexGrow: 0,
    height: 48, // room for the chips plus their breathing space
    marginBottom: 10,
  },
  chipRow: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 18,
    minHeight: 34,
    justifyContent: 'center',
    backgroundColor: '#F2FDF1',
    borderWidth: 1,
    borderColor: '#d7f5d6',
  },
  chipSelected: {
    backgroundColor: '#05dd00',
    borderColor: '#05dd00',
  },
  chipText: {
    fontSize: 13,
    color: '#0a8f00',
    fontWeight: '600',
    lineHeight: 17,
    includeFontPadding: false,
  },
  chipTextSelected: {
    color: '#ffffff',
  },

  actionError: {
    color: '#d33',
    fontSize: 13,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },

  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 100, // clearance for the floating tab bar
    flexGrow: 1,
  },

  // Skeleton grid shown while the first events load
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  skeletonTile: {
    marginBottom: 12,
  },
  // Two cards per row; space-between keeps a lone last card at 48% width
  row: {
    justifyContent: 'space-between',
  },

  card: {
    width: '48%',
    height: 150,
    borderRadius: 16,
    overflow: 'hidden', // clips the image + overlay to the rounded corners
    backgroundColor: '#f0f0f0',
    marginBottom: 12,
    elevation: 2, //elevate z-axis (depth)
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  // Solid dark layer so the white text stays readable on any photo.
  cardOverlay: {
    position: 'absolute',
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  cardTag: {
    color: '#05dd00',
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  cardTitle: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13,
    textAlign: 'center',
  },
  cardDate: {
    color: '#eeeeee',
    fontSize: 11,
    marginTop: 4,
    textAlign: 'center',
  },
  cardLocation: {
    color: '#dddddd',
    fontSize: 11,
    marginTop: 2,
    textAlign: 'center',
  },

  // The save / join buttons under the text. They turn green once switched on.
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  actionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonOn: {
    backgroundColor: '#05dd00',
  },

  // Loading / error / empty states
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingTop: 60,
    gap: 6,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#444',
    marginTop: 6,
  },
  stateText: {
    fontSize: 13,
    color: '#888',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 12,
    backgroundColor: '#05dd00',
    paddingVertical: 10,
    paddingHorizontal: 28,
    borderRadius: 20,
  },
  retryText: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
});
