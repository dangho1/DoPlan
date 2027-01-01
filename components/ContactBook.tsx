import { alertFailed, alertNotSaved } from "@/lib/alertNotSaved";
import { WaitingRows } from "@/components/WaitingRows";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useIsKid } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import {
  useContactsOf,
  useImportContacts,
  useSaveContact,
} from "@/hooks/queries/useContacts";
import { groupContacts, type ContactGroup } from "@/lib/contactGroups";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import * as PhoneContacts from "expo-contacts";
import {
  Alert,
  FlatList,
  Keyboard,
  Linking,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  Chip,
  EmptyState,
  Field,
  IconButton,
  RowGroup,
  ScreenHeader,
  Sheet,
  showToast,
} from "./ui";
import {
  changedNumbers,
  fromPhoneCard,
  newPhoneContacts,
  type PhoneContact,
} from "@/lib/contactImport";
import { getLocale, useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { removeWithUndo, undoAdded } from "@/lib/undoable";

const NO_CHILDREN: Child[] = [];

const AVATAR_SIZE = 44;

/**
 * The contact list of one child, or of all children when none is given. Each
 * contact is stored per child, because that decides who can see it, but the
 * same person for several children is shown and edited as one.
 */
export function ContactBook({
  childId,
  childName = "",
  bottomInset,
}: {
  childId?: string;
  childName?: string;
  bottomInset: number;
}) {
  const { t } = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: children = NO_CHILDREN, isLoading: childrenLoading } = useChildren(userId);
  const allIds = useMemo(() => {
    const ids = children.map((child) => child.id);
    return childId && !ids.includes(childId) ? [childId, ...ids] : ids;
  }, [childId, children]);
  const nameOf = (id: string) =>
    children.find((child) => child.id === id)?.name.trim() ?? childName.trim();
  const namesOf = (ids: string[]) => ids.map(nameOf).join(", ");

  const { rows: contactRows, isLoading: contactsLoading } = useContactsOf(allIds);
  const isLoading = childrenLoading || contactsLoading;
  const contacts = useMemo(
    () =>
      groupContacts(contactRows)
        .filter((group) => !childId || group.rows.some((row) => row.child_id === childId))
        .sort((a, b) => a.name.localeCompare(b.name, getLocale())),
    [childId, contactRows],
  );
  const saveContact = useSaveContact();
  const importContacts = useImportContacts();

  // Which children the form or the import is about.
  const [childIds, setChildIds] = useState<string[]>([]);
  const [childError, setChildError] = useState(false);
  const defaultIds = childId ? [childId] : allIds.length === 1 ? allIds : [];
  const { data: guardians = {} } = useChildGuardians(allIds);
  const chooseChildren = (ids: string[]) => {
    setChildIds(ids);
    setChildError(false);
  };

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ContactGroup | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [importing, setImporting] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const [phoneContacts, setPhoneContacts] = useState<PhoneContact[]>([]);
  // Read when the page opens, to notice numbers that have changed.
  const [phoneCards, setPhoneCards] = useState<PhoneContact[]>([]);
  const [phoneSearch, setPhoneSearch] = useState("");
  const [limitedAccess, setLimitedAccess] = useState(false);
  const [selectedPhones, setSelectedPhones] = useState<Set<number>>(() => new Set());

  const visibleContacts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return contacts;

    return contacts.filter((contact) =>
      [contact.name, contact.role, contact.phone_number, contact.email, contact.address]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query)),
    );
  }, [contacts, search]);

  const resetForm = () => {
    setName("");
    setRole("");
    setPhone("");
    setEmail("");
    setNotes("");
    setAddress("");
    setEditing(null);
    setError(null);
    chooseChildren(defaultIds);
  };

  const isKid = useIsKid(childId);
  const openAdd = () => {
    resetForm();
    setOpen(true);
  };

  const openEdit = (contact: ContactGroup) => {
    setEditing(contact);
    chooseChildren(contact.rows.map((row) => row.child_id));
    setName(contact.name);
    setRole(contact.role || "");
    setPhone(contact.phone_number || "");
    setEmail(contact.email || "");
    setNotes(contact.notes || "");
    setAddress(contact.address || "");
    setError(null);
    setOpen(true);
  };

  const handleSave = () => {
    if (!name.trim()) {
      setError(t("contacts.nameRequired"));
      return;
    }
    if (childIds.length === 0) {
      setChildError(true);
      return;
    }
    if (!userId) return;

    saveContact.mutate(
      {
        contact: {
          name: name.trim(),
          role: role.trim() || null,
          phone_number: phone.trim() || null,
          email: email.trim() || null,
          notes: notes.trim() || null,
          address: address.trim() || null,
        },
        userId,
        rows: editing?.rows ?? [],
        childIds,
      },
      {
        onSuccess: (ids) => {
          setOpen(false);
          resetForm();
          showToast(
            t(isOffline() ? "offline.saved" : "common.saved"),
            editing ? undefined : undoAdded([{ table: "contacts", ids }]),
          );
        },
        onError: () => setError(t("contacts.saveFailed")),
      },
    );
  };

  const readPhoneContacts = async () => {
    const { data } = await PhoneContacts.getContactsAsync({
      fields: [
        PhoneContacts.Fields.Name,
        PhoneContacts.Fields.PhoneNumbers,
        PhoneContacts.Fields.Emails,
        PhoneContacts.Fields.Addresses,
      ],
    });
    return (data ?? [])
      .map(fromPhoneCard)
      .filter((contact) => contact !== null)
      .sort((a, b) => a.name.localeCompare(b.name, getLocale()));
  };

  const importFromPhone = async () => {
    if (importing) return;
    setImporting(true);

    try {
      const permission = await PhoneContacts.requestPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(t("contacts.accessTitle"), t("contacts.accessBody"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("chat.openSettings"), onPress: () => Linking.openSettings() },
        ]);
        return;
      }

      setLimitedAccess(permission.accessPrivileges === "limited");
      setPhoneContacts(await readPhoneContacts());
      setSelectedPhones(new Set());
      chooseChildren(defaultIds);
      setPhoneSearch("");
      setSyncOpen(true);
    } catch {
      Alert.alert(t("contacts.openFailed"), t("common.tryAgain"));
    } finally {
      setImporting(false);
    }
  };

  // iOS lets a person share only some contacts; this asks for more of them.
  const allowMoreContacts = async () => {
    try {
      await PhoneContacts.presentAccessPickerAsync();
      setSelectedPhones(new Set());
      setPhoneContacts(await readPhoneContacts());
    } catch {
      Alert.alert(t("contacts.openFailed"), t("common.tryAgain"));
    }
  };

  // The system's own picker: DoPlan only gets the one card that is chosen.
  const fillFromPhone = async () => {
    if (importing) return;
    Keyboard.dismiss();
    setImporting(true);
    try {
      const picked = await PhoneContacts.presentContactPickerAsync();
      const card = picked ? fromPhoneCard(picked) : null;
      if (!card) return;
      setName(card.name);
      setPhone(card.phone ?? "");
      setEmail(card.email ?? "");
      setAddress(card.address ?? "");
      setError(null);
    } catch {
      Alert.alert(t("contacts.openFailed"), t("common.tryAgain"));
    } finally {
      setImporting(false);
    }
  };

  // Compare with the phone, but only when access was given earlier: opening the
  // page must never bring up the permission question.
  const hasContacts = contacts.length > 0;
  useEffect(() => {
    if (!hasContacts) return;
    let cancelled = false;
    const load = async () => {
      const permission = await PhoneContacts.getPermissionsAsync();
      if (permission.status !== "granted") return;
      const cards = await readPhoneContacts();
      if (!cancelled) setPhoneCards(cards);
    };
    void load().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hasContacts]);
  const changes = useMemo(() => changedNumbers(contacts, phoneCards), [contacts, phoneCards]);

  const updateNumber = (contact: ContactGroup, phoneNumber: string) => {
    if (!userId) return;
    saveContact.mutate(
      {
        contact: { name: contact.name, phone_number: phoneNumber },
        userId,
        rows: contact.rows,
        childIds: contact.rows.map((row) => row.child_id),
      },
      { onError: () => alertNotSaved() },
    );
  };

  // Someone already saved for every chosen child is left out of the list.
  const importable = useMemo(() => {
    const incoming = phoneContacts.map((contact) => ({ ...contact, phone_number: contact.phone }));
    const fresh = new Set(
      (childIds.length > 0 ? childIds : allIds).flatMap((id) =>
        newPhoneContacts(
          incoming,
          contactRows.filter((contact) => contact.child_id === id),
        ).map((contact) => `${contact.name}|${contact.phone}|${contact.email}`),
      ),
    );
    const query = phoneSearch.trim().toLowerCase();
    return phoneContacts
      .map((contact, index) => ({ contact, index }))
      .filter(
        ({ contact }) =>
          fresh.has(`${contact.name}|${contact.phone}|${contact.email}`) &&
          (!query ||
            contact.name.toLowerCase().includes(query) ||
            contact.phones.some((number) => number.includes(query))),
      );
  }, [allIds, childIds, contactRows, phoneContacts, phoneSearch]);

  const togglePhone = (index: number) => {
    setSelectedPhones((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const importSelected = () => {
    if (!userId || selectedPhones.size === 0 || importContacts.isPending) return;
    if (childIds.length === 0) {
      setChildError(true);
      return;
    }
    const selected = phoneContacts.filter((_, index) => selectedPhones.has(index));
    importContacts.mutate(
      {
        contacts: selected.map((contact) => ({
          name: contact.name,
          phone_number: contact.phone,
          email: contact.email,
          role: null,
          notes: null,
          address: contact.address,
        })),
        userId,
        childIds,
      },
      {
        onSuccess: (imported) => {
          setSyncOpen(false);
          if (imported === 0) Alert.alert(t("contacts.alreadySaved"));
        },
        onError: () => alertFailed(t("contacts.importFailed")),
      },
    );
  };

  const confirmDelete = (contact: ContactGroup) => {
    const remove = (rows: ContactGroup["rows"]) => {
      try {
        removeWithUndo("contacts", rows.map((row) => row.id));
        setOpen(false);
      } catch {
        alertNotSaved();
      }
    };
    const own = contact.rows.filter((row) => row.child_id === childId);
    const several = contact.rows.length > 1;
    Alert.alert(
      t("contacts.deleteTitle"),
      t("contacts.deleteBody", {
        name: contact.name,
        child: namesOf(contact.rows.map((row) => row.child_id)),
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        ...(several && own.length > 0
          ? [
              {
                text: t("contacts.deleteOnlyFor", { name: nameOf(own[0].child_id) }),
                onPress: () => remove(own),
              },
            ]
          : []),
        {
          text: t(several ? "contacts.deleteForAll" : "common.delete"),
          style: "destructive" as const,
          onPress: () => remove(contact.rows),
        },
      ],
    );
  };

  // Same choice in the form and in the import: which children, and who sees it.
  const seenBy = [
    ...new Set(
      childIds
        .flatMap((id) => guardians[id] ?? [])
        .filter((person) => person.userId !== userId)
        .map((person) => person.name || t("child.guardian")),
    ),
  ].join(", ");
  const removedFrom = (editing?.rows ?? [])
    .map((row) => row.child_id)
    .filter((id) => !childIds.includes(id));
  const childChoice = (
    <View style={{ marginBottom: spacing.lg }}>
      {allIds.length > 1 ? (
        <>
          <AppText variant="label" tone="secondary" style={{ marginBottom: spacing.sm }}>
            {t("personal.who")}
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            <Chip
              label={t("calendar.allChildren")}
              selected={childIds.length === allIds.length}
              onPress={() => chooseChildren(childIds.length === allIds.length ? [] : allIds)}
            />
            {allIds.map((id) => (
              <Chip
                key={id}
                label={nameOf(id)}
                selected={childIds.includes(id)}
                onPress={() =>
                  chooseChildren(
                    childIds.includes(id)
                      ? childIds.filter((item) => item !== id)
                      : allIds.filter((item) => item === id || childIds.includes(item)),
                  )
                }
              />
            ))}
          </View>
        </>
      ) : null}
      {childError ? (
        <AppText variant="caption" tone="danger" style={{ marginTop: spacing.sm }}>
          {t("contacts.chooseChild")}
        </AppText>
      ) : seenBy ? (
        <AppText variant="caption" tone="secondary" style={{ marginTop: spacing.sm }}>
          {t("contacts.seenBy", { names: seenBy })}
        </AppText>
      ) : null}
      {open && removedFrom.length > 0 && childIds.length > 0 ? (
        <AppText variant="caption" tone="danger" style={{ marginTop: spacing.xs }}>
          {t("contacts.removedFrom", { names: namesOf(removedFrom) })}
        </AppText>
      ) : null}
    </View>
  );

  const call = (number: string) =>
    Linking.openURL(`tel:${number}`).catch(() => Alert.alert(t("contacts.callFailed")));

  const mail = (address: string) =>
    Linking.openURL(`mailto:${address}`).catch(() => Alert.alert(t("contacts.emailFailed")));

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("contacts.title")}
        subtitle={childId ? childName || undefined : t("expenses.family")}
        showBack
        backFallback="/(tabs)/profile"
        right={
          isKid ? undefined : (
            <IconButton icon="add" label={t("contacts.add")} onPress={openAdd} filled />
          )
        }
      />

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="callout" tone="secondary">
            {t("contacts.loading")}
          </AppText>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.page,
            paddingBottom: bottomInset + 24,
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          {contacts.length > 0 ? (
            <Field
              label=""
              value={search}
              onChangeText={setSearch}
              placeholder={t("contacts.search")}
              icon="search-outline"
              autoCapitalize="none"
              containerStyle={{ marginBottom: spacing.md }}
            />
          ) : null}

          <Button
            label={t("contacts.importTitle")}
            icon="phone-portrait-outline"
            variant="secondary"
            loading={importing && !open}
            onPress={importFromPhone}
            style={{ marginBottom: spacing.lg }}
          />

          {changes.map(({ contact, phone: newNumber }) => (
            <View
              key={contact.rows[0].id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                backgroundColor: colors.primarySoft,
                borderRadius: radius.lg,
                padding: spacing.lg,
                marginBottom: spacing.md,
              }}
            >
              <View style={{ flex: 1 }}>
                <AppText variant="callout">
                  {t("contacts.numberChanged", { name: contact.name })}
                </AppText>
                <AppText variant="footnote" tone="secondary">
                  {`${contact.phone_number} → ${newNumber}`}
                </AppText>
              </View>
              <Button
                label={t("contacts.updateNumber")}
                size="sm"
                fullWidth={false}
                disabled={saveContact.isPending}
                onPress={() => updateNumber(contact, newNumber)}
              />
            </View>
          ))}

          <WaitingRows
            table="contacts"
            childIds={childId ? [childId] : allIds}
            loaded={contactRows}
            empty={
              contacts.length === 0 ? (
                <EmptyState
                  icon="people-outline"
                  title={t("contacts.emptyTitle")}
                  message={
                    childName
                      ? t("contacts.emptyMessageNamed", { name: childName })
                      : t("contacts.emptyMessage")
                  }
                  actionLabel={isKid ? undefined : t("contacts.emptyAction")}
                  onAction={isKid ? undefined : openAdd}
                />
              ) : null
            }
          />
          {contacts.length === 0 ? null : visibleContacts.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title={t("contacts.noMatches")}
              message={t("contacts.noMatchesMessage")}
            />
          ) : (
            <RowGroup>
              {visibleContacts.map((contact) => (
                <View key={contact.rows[0].id}>
                  <Pressable
                    accessibilityRole={isKid ? undefined : "button"}
                    disabled={isKid}
                    onPress={() => openEdit(contact)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: spacing.md,
                      padding: spacing.md,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Avatar name={contact.name} size={AVATAR_SIZE} />
                    <View style={{ flex: 1 }}>
                      <AppText variant="callout" weight="600" numberOfLines={1}>
                        {contact.name}
                      </AppText>
                      {contact.role ? (
                        <AppText variant="footnote" tone="secondary" numberOfLines={1}>
                          {contact.role}
                        </AppText>
                      ) : null}
                      {allIds.length > 1 && (!childId || contact.rows.length > 1) ? (
                        <AppText variant="caption" tone="secondary" numberOfLines={2}>
                          {t("contacts.belongsTo", {
                            names: namesOf(contact.rows.map((row) => row.child_id)),
                          })}
                        </AppText>
                      ) : null}
                    </View>
                    {isKid ? null : (
                      <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
                    )}
                  </Pressable>

                  {contact.phone_number ||
                  contact.email ||
                  contact.notes ||
                  contact.address ? (
                    <View
                      style={{
                        // In line with the name.
                        paddingLeft: spacing.md + AVATAR_SIZE + spacing.md,
                        paddingRight: spacing.md,
                        paddingBottom: spacing.md,
                        gap: spacing.sm,
                      }}
                    >
                      {contact.phone_number ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("contacts.call", { number: contact.phone_number })}
                          onPress={() => call(contact.phone_number!)}
                          style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
                        >
                          <Ionicons name="call-outline" size={16} color={colors.primary} />
                          <AppText variant="callout" tone="primary">
                            {contact.phone_number}
                          </AppText>
                        </Pressable>
                      ) : null}
                      {contact.email ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("contacts.emailTo", { address: contact.email })}
                          onPress={() => mail(contact.email!)}
                          style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
                        >
                          <Ionicons name="mail-outline" size={16} color={colors.primary} />
                          <AppText variant="callout" tone="primary" numberOfLines={1}>
                            {contact.email}
                          </AppText>
                        </Pressable>
                      ) : null}
                      {contact.address ? (
                        <Pressable
                          accessibilityRole="link"
                          accessibilityLabel={t("contacts.openMap", { address: contact.address })}
                          onPress={() =>
                            Linking.openURL(
                              `https://maps.apple.com/?q=${encodeURIComponent(contact.address!)}`,
                            )
                          }
                          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                        >
                          <Ionicons name="location-outline" size={15} color={colors.primary} />
                          <AppText variant="footnote" tone="primary" numberOfLines={2}>
                            {contact.address}
                          </AppText>
                        </Pressable>
                      ) : null}

                      {contact.notes ? (
                        <View style={{ flexDirection: "row", gap: spacing.sm }}>
                          <Ionicons
                            name="document-text-outline"
                            size={16}
                            color={colors.inkTertiary}
                            style={{ marginTop: 2 }}
                          />
                          <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
                            {contact.notes}
                          </AppText>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ))}
            </RowGroup>
          )}
        </ScrollView>
      )}

      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={editing ? t("contacts.editTitle") : t("contacts.newTitle")}
        footer={
          <Button
            label={editing ? t("contacts.saveChanges") : t("contacts.add")}
            loading={saveContact.isPending}
            onPress={handleSave}
          />
        }
      >
        {editing ? null : (
          <Button
            label={t("contacts.importTitle")}
            icon="phone-portrait-outline"
            variant="secondary"
            loading={importing}
            onPress={() => void fillFromPhone()}
            style={{ marginBottom: spacing.lg }}
          />
        )}
        {childChoice}
        <Field
          label={t("common.name")}
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError(null);
          }}
          error={error}
          placeholder={t("contacts.namePlaceholder")}
          autoCapitalize="words"
        />
        <Field
          label={t("contacts.role")}
          value={role}
          onChangeText={setRole}
          placeholder={t("contacts.rolePlaceholder")}
          autoCapitalize="sentences"
        />
        <Field
          label={t("contacts.phone")}
          value={phone}
          onChangeText={setPhone}
          placeholder={t("common.optional")}
          keyboardType="phone-pad"
        />
        <Field
          label={t("contacts.email")}
          value={email}
          onChangeText={setEmail}
          placeholder={t("common.optional")}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label={t("contacts.address")}
          value={address}
          onChangeText={setAddress}
          placeholder={t("common.optional")}
          autoCapitalize="words"
        />
        <Field
          label={t("contacts.notes")}
          value={notes}
          onChangeText={setNotes}
          placeholder={t("contacts.notesPlaceholder")}
          multiline
        />
        {editing ? (
          <Button
            label={t("common.delete")}
            icon="trash-outline"
            variant="ghost"
            onPress={() => confirmDelete(editing)}
          />
        ) : null}
      </Sheet>

      <Sheet
        visible={syncOpen}
        scroll={false}
        onClose={() => setSyncOpen(false)}
        title={t("contacts.importTitle")}
        subtitle={
          selectedPhones.size === 1
            ? t("contacts.oneSelected")
            : t("contacts.selected", { count: `${selectedPhones.size}` })
        }
        footer={
          <Button
            label={
              selectedPhones.size === 1
                ? t("contacts.importOne")
                : t("contacts.importMany", { count: `${selectedPhones.size}` })
            }
            loading={importContacts.isPending}
            disabled={selectedPhones.size === 0}
            onPress={importSelected}
          />
        }
      >
        {childChoice}
        {phoneContacts.length > 0 ? (
          <Field
            value={phoneSearch}
            onChangeText={setPhoneSearch}
            placeholder={t("contacts.search")}
            accessibilityLabel={t("contacts.search")}
            icon="search-outline"
            autoCorrect={false}
            containerStyle={{ marginBottom: spacing.sm }}
          />
        ) : null}
        {limitedAccess ? (
          <Button
            label={t("contacts.allowMore")}
            variant="ghost"
            size="sm"
            onPress={() => void allowMoreContacts()}
          />
        ) : null}
        <FlatList
          data={importable}
          keyExtractor={({ index }) => `${index}`}
          extraData={selectedPhones}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          style={{ height: Math.min(420, windowHeight * 0.45) }}
          ListEmptyComponent={
            <AppText variant="footnote" tone="secondary" style={{ paddingVertical: spacing.lg }}>
              {t(
                phoneContacts.length === 0
                  ? "contacts.noneOnDevice"
                  : phoneSearch.trim()
                    ? "contacts.noMatches"
                    : "contacts.alreadySaved",
              )}
            </AppText>
          }
          renderItem={({ item: { contact, index } }) => {
            const selected = selectedPhones.has(index);
            return (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() => togglePhone(index)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.line,
                }}
              >
                <View style={{ flex: 1 }}>
                  <AppText variant="callout">{contact.name}</AppText>
                  {contact.phone ? (
                    <AppText variant="caption" tone="secondary">
                      {contact.phone}
                    </AppText>
                  ) : null}
                </View>
                <Ionicons
                  name={selected ? "checkmark-circle" : "ellipse-outline"}
                  size={22}
                  color={selected ? colors.primary : colors.inkTertiary}
                />
              </Pressable>
            );
          }}
        />
      </Sheet>
    </View>
  );
}
