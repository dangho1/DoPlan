import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useContacts, useDeleteContact, useImportContacts, useSaveContact } from "@/hooks/queries/useContacts";
import type { Contact } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import * as PhoneContacts from "expo-contacts";
import { Alert, Linking, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  EmptyState,
  Field,
  IconButton,
  ScreenHeader,
  Sheet,
} from "../../../components/ui";

interface ContactsProps {
  childName?: string;
  childId?: string;
  onBack?: () => void;
}

export default function Contacts({ childName, childId, onBack }: ContactsProps) {
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const params = useLocalSearchParams<{ childName?: string; childId?: string }>();
  const resolvedChildName =
    childName ?? (typeof params.childName === "string" ? params.childName : "");
  const resolvedChildId = childId ?? (typeof params.childId === "string" ? params.childId : "");
  const handleBack = onBack ?? (() => router.back());

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: contacts = [], isLoading } = useContacts(resolvedChildId);
  const saveContact = useSaveContact(resolvedChildId);
  const deleteContact = useDeleteContact(resolvedChildId);
  const importContacts = useImportContacts(resolvedChildId);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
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
  const [phoneContacts, setPhoneContacts] = useState<
    { name: string; phone: string | null; email: string | null }[]
  >([]);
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
  };

  const openAdd = () => {
    resetForm();
    setOpen(true);
  };

  const openEdit = (contact: Contact) => {
    setEditing(contact);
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
      setError("Add a name.");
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
        editingId: editing?.id,
      },
      {
        onSuccess: () => {
          setOpen(false);
          resetForm();
        },
        onError: () => setError("Couldn't save this contact. Try again."),
      },
    );
  };

  const importFromPhone = async () => {
    if (importing) return;
    setImporting(true);

    try {
      const permission = await PhoneContacts.requestPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(
          "Contacts access needed",
          "Allow contact access in the system settings to import people.",
        );
        return;
      }

      const { data } = await PhoneContacts.getContactsAsync({
        fields: [
          PhoneContacts.Fields.Name,
          PhoneContacts.Fields.PhoneNumbers,
          PhoneContacts.Fields.Emails,
        ],
      });

      const mapped = (data ?? [])
        .filter((contact) => contact.name?.trim())
        .map((contact) => ({
          name: contact.name!.trim(),
          phone: contact.phoneNumbers?.[0]?.number ?? null,
          email: contact.emails?.[0]?.email ?? null,
        }));

      setPhoneContacts(mapped);
      setSelectedPhones(new Set());
      setSyncOpen(true);
    } catch {
      Alert.alert("Couldn't open contacts", "Please try again.");
    } finally {
      setImporting(false);
    }
  };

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
    const selected = phoneContacts.filter((_, index) => selectedPhones.has(index));
    importContacts.mutate(
      {
        contacts: selected.map((contact) => ({
          name: contact.name,
          phone_number: contact.phone,
          email: contact.email,
          role: null,
          notes: null,
          address: null,
        })),
        userId,
      },
      {
        onSuccess: (imported) => {
          setSyncOpen(false);
          if (imported === 0) Alert.alert("These contacts are already saved.");
        },
        onError: () => Alert.alert("Couldn't import contacts", "Please try again."),
      },
    );
  };

  const confirmDelete = (contact: Contact) => {
    Alert.alert("Delete contact?", `${contact.name} will be removed from ${resolvedChildName}'s contacts.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => deleteContact.mutate(contact.id),
      },
    ]);
  };

  const call = (number: string) =>
    Linking.openURL(`tel:${number}`).catch(() => Alert.alert("Couldn't start a call"));

  const mail = (address: string) =>
    Linking.openURL(`mailto:${address}`).catch(() => Alert.alert("Couldn't open email"));

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title="Contacts"
        subtitle={resolvedChildName || undefined}
        showBack
        onBack={handleBack}
        right={
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <IconButton
              icon="download-outline"
              label="Import from phone contacts"
              onPress={importFromPhone}
              disabled={importing}
            />
            <IconButton icon="add" label="Add contact" onPress={openAdd} filled />
          </View>
        }
      />

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="callout" tone="secondary">
            Loading contacts…
          </AppText>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.xl,
            paddingBottom: tabBarHeight + 24,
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
              placeholder="Search contacts"
              icon="search-outline"
              autoCapitalize="none"
              containerStyle={{ marginBottom: spacing.md }}
            />
          ) : null}

          {contacts.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title="No contacts yet"
              message={`Keep ${resolvedChildName ? `${resolvedChildName}'s ` : ""}teachers, coaches and doctors in one place.`}
              actionLabel="Add a contact"
              onAction={openAdd}
            />
          ) : visibleContacts.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title="No matches"
              message="Try a different name, role or phone number."
            />
          ) : (
            visibleContacts.map((contact) => (
              <View
                key={contact.id}
                style={{
                  backgroundColor: colors.surface,
                  borderRadius: radius.lg,
                  borderWidth: 1,
                  borderColor: colors.line,
                  padding: spacing.lg,
                  marginBottom: spacing.md,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                  <Avatar name={contact.name} size={46} />
                  <View style={{ flex: 1 }}>
                    <AppText variant="subhead" numberOfLines={1}>
                      {contact.name}
                    </AppText>
                    {contact.role ? (
                      <AppText variant="footnote" tone="secondary" numberOfLines={1}>
                        {contact.role}
                      </AppText>
                    ) : null}
                  </View>
                  <IconButton icon="pencil" label={`Edit ${contact.name}`} onPress={() => openEdit(contact)} size={18} />
                  <IconButton
                    icon="trash-outline"
                    label={`Delete ${contact.name}`}
                    onPress={() => confirmDelete(contact)}
                    size={18}
                    tint={colors.danger}
                  />
                </View>

                {contact.phone_number ||
                contact.email ||
                contact.notes ||
                contact.address ? (
                  <View
                    style={{
                      marginTop: spacing.md,
                      paddingTop: spacing.md,
                      borderTopWidth: 1,
                      borderTopColor: colors.line,
                      gap: spacing.sm,
                    }}
                  >
                    {contact.phone_number ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Call ${contact.phone_number}`}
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
                        accessibilityLabel={`Email ${contact.email}`}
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
                        accessibilityLabel={`Open map for ${contact.address}`}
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
            ))
          )}
        </ScrollView>
      )}

      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit contact" : "New contact"}
        subtitle={resolvedChildName || undefined}
        footer={
          <Button
            label={editing ? "Save changes" : "Add contact"}
            loading={saveContact.isPending}
            onPress={handleSave}
          />
        }
      >
        <Field
          label="Name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError(null);
          }}
          error={error}
          placeholder="e.g. Ms. Johnson"
          autoCapitalize="words"
          autoFocus={!editing}
        />
        <Field
          label="Role"
          value={role}
          onChangeText={setRole}
          placeholder="Teacher, coach, doctor…"
          autoCapitalize="sentences"
        />
        <Field
          label="Phone"
          value={phone}
          onChangeText={setPhone}
          placeholder="Optional"
          keyboardType="phone-pad"
        />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="Optional"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label="Address"
          value={address}
          onChangeText={setAddress}
          placeholder="Optional"
          autoCapitalize="words"
        />
        <Field
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          placeholder="Anything worth remembering"
          multiline
        />
      </Sheet>

      <Sheet
        visible={syncOpen}
        onClose={() => setSyncOpen(false)}
        title="Import from phone"
        subtitle={`${selectedPhones.size} selected`}
        footer={
          <Button
            label={`Import ${selectedPhones.size} ${selectedPhones.size === 1 ? "contact" : "contacts"}`}
            loading={importContacts.isPending}
            disabled={selectedPhones.size === 0}
            onPress={importSelected}
          />
        }
      >
        {phoneContacts.length === 0 ? (
          <AppText variant="footnote" tone="secondary">
            No contacts found on this device.
          </AppText>
        ) : (
          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            {phoneContacts.map((contact, index) => {
              const selected = selectedPhones.has(index);
              return (
                <Pressable
                  key={`${contact.name}-${index}`}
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
            })}
          </ScrollView>
        )}
      </Sheet>
    </View>
  );
}
