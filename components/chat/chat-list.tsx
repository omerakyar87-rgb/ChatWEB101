'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import Image from 'next/image'

interface Chat {
  id: string
  name: string
  avatar_url?: string
  is_group: boolean
  last_message?: string
  last_message_at?: string
  unread_count?: number
}

interface ChatListProps {
  selectedId?: string
  onSelect: (id: string) => void
}

interface SearchUser {
  id: string
  email?: string
  full_name?: string
  display_name?: string
  avatar_url?: string
}

export function ChatList({ selectedId, onSelect }: ChatListProps) {
  const [chats, setChats] = useState<Chat[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [showNewChat, setShowNewChat] = useState(false)
  const [newChatSearch, setNewChatSearch] = useState('')
  const [searchResults, setSearchResults] = useState<SearchUser[]>([])
  const [searchingUsers, setSearchingUsers] = useState(false)
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null)
  const [showNewGroup, setShowNewGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    loadChats()
  }, [])

  useEffect(() => {
    if (!showNewChat) {
      setNewChatSearch('')
      setSearchResults([])
      return
    }

    const query = newChatSearch.trim()
    if (query.length < 2) {
      setSearchResults([])
      return
    }

    const timer = setTimeout(() => {
      searchUsers(query)
    }, 350)

    return () => clearTimeout(timer)
  }, [newChatSearch, showNewChat])

  const loadChats = async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return

    // Get conversations where user is a member
    const { data: memberData } = await supabase
      .from('conversation_members')
      .select('conversation_id')
      .eq('user_id', user.id)

    if (!memberData || memberData.length === 0) {
      setChats([])
      setLoading(false)
      return
    }

    const conversationIds = memberData.map(m => m.conversation_id)

    const { data } = await supabase
      .from('conversations')
      .select(`
        id,
        name,
        avatar_url,
        is_group,
        messages (content, created_at)
      `)
      .in('id', conversationIds)
      .order('updated_at', { ascending: false })

    if (data) {
      setChats(
        data.map((chat: any) => ({
          ...chat,
          name: chat.name || 'Sohbet',
          last_message: chat.messages?.[0]?.content,
          last_message_at: chat.messages?.[0]?.created_at,
        }))
      )
    }

    setLoading(false)
  }

  const createGroup = async () => {
    if (!newGroupName.trim()) return

    setCreating(true)
    try {
      const response = await fetch('/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: newGroupName.trim(),
          isGroup: true,
          memberIds: [],
        }),
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result?.error || 'Grup oluşturulamadı')
      }

      setNewGroupName('')
      setShowNewGroup(false)
      loadChats()
      onSelect(result.id)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Bilinmeyen bir hata oluştu'
      console.error('Error creating group:', message)
      alert(`Grup oluşturulamadı: ${message}`)
    } finally {
      setCreating(false)
    }
  }

  const searchUsers = async (query: string) => {
    try {
      setSearchingUsers(true)
      const supabase = createClient()
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError) {
        throw new Error(userError.message || 'Kullanici bilgisi alinamadi')
      }

      if (!user) {
        setSearchResults([])
        return
      }

      // Keep PostgREST filter syntax safe for user-entered text.
      const safeQuery = query.replace(/[,%()]/g, ' ').trim()
      if (safeQuery.length < 2) {
        setSearchResults([])
        return
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, full_name, display_name, avatar_url')
        .neq('id', user.id)
        .or(
          `display_name.ilike.%${safeQuery}%,full_name.ilike.%${safeQuery}%,email.ilike.%${safeQuery}%`
        )
        .limit(10)

      if (error) {
        throw new Error(error.message || 'Kullanici arama hatasi')
      }
      setSearchResults(data || [])
    } catch (error) {
      const message =
        error instanceof Error ? error.message : JSON.stringify(error)
      console.error('User search error:', message)
      setSearchResults([])
      alert(`Kullanici arama basarisiz: ${message}`)
    } finally {
      setSearchingUsers(false)
    }
  }

  const inviteToChat = async (targetUserId: string) => {
    try {
      setInvitingUserId(targetUserId)
      const response = await fetch('/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          isGroup: false,
          memberIds: [targetUserId],
        }),
      })

      const result = await response.json()
      if (!response.ok) {
        throw new Error(result?.error || 'Davet gönderilemedi')
      }

      setShowNewChat(false)
      setNewChatSearch('')
      setSearchResults([])
      await loadChats()
      onSelect(result.id)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Bilinmeyen bir hata oluştu'
      alert(`Davet gönderilemedi: ${message}`)
    } finally {
      setInvitingUserId(null)
    }
  }

  const filteredChats = chats.filter((chat) =>
    chat.name?.toLowerCase().includes(search.toLowerCase())
  )

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  const getDisplayName = (foundUser: SearchUser) =>
    foundUser.display_name ||
    foundUser.full_name ||
    foundUser.email ||
    'Kullanici'

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-border">
        <Input
          type="search"
          placeholder="Sohbetleri ara..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full"
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-full text-muted-foreground">
            Yükleniyor...
          </div>
        ) : filteredChats.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground p-4 text-center">
            <p>Henüz sohbet yok</p>
            <p className="text-sm mt-2">Yeni bir sohbet veya grup başlatın</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredChats.map((chat) => (
              <button
                key={chat.id}
                onClick={() => onSelect(chat.id)}
                className={`w-full p-4 hover:bg-muted transition-colors text-left ${
                  selectedId === chat.id ? 'bg-muted' : ''
                }`}
              >
                <div className="flex gap-3 items-center">
                  {chat.avatar_url ? (
                    <Image
                      src={chat.avatar_url}
                      alt={chat.name}
                      width={48}
                      height={48}
                      className="w-12 h-12 rounded-full object-cover"
                    />
                  ) : (
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center text-sm font-medium ${
                      chat.is_group ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
                    }`}>
                      {getInitials(chat.name)}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-foreground truncate">
                        {chat.name}
                      </h3>
                      {chat.is_group && (
                        <span className="text-xs bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                          Grup
                        </span>
                      )}
                    </div>
                    {chat.last_message && (
                      <p className="text-sm text-muted-foreground truncate">
                        {chat.last_message}
                      </p>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="p-4 border-t border-border flex gap-2">
        <Dialog open={showNewChat} onOpenChange={setShowNewChat}>
          <DialogTrigger asChild>
            <Button className="flex-1" size="sm">
              Yeni Sohbet
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Yeni Sohbet Baslat</DialogTitle>
              <DialogDescription>
                Kullanici ara ve davet gonder.
              </DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-3">
              <Input
                type="text"
                placeholder="Kullanici ara..."
                value={newChatSearch}
                onChange={(e) => setNewChatSearch(e.target.value)}
              />
              {newChatSearch.trim().length < 2 ? (
                <p className="text-sm text-muted-foreground">
                  Aramak icin en az 2 karakter yazin.
                </p>
              ) : searchingUsers ? (
                <p className="text-sm text-muted-foreground">
                  Kullanici araniyor...
                </p>
              ) : searchResults.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Kullanici bulunamadi.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Kisiler
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {searchResults.length} sonuc
                    </p>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {searchResults.map((foundUser) => (
                    <div
                      key={foundUser.id}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3 bg-card"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {foundUser.avatar_url ? (
                          <Image
                            src={foundUser.avatar_url}
                            alt={getDisplayName(foundUser)}
                            width={36}
                            height={36}
                            className="w-9 h-9 rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center">
                            {getInitials(getDisplayName(foundUser))}
                          </div>
                        )}
                        <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {getDisplayName(foundUser)}
                        </p>
                          <div className="flex items-center gap-2">
                            {foundUser.email && (
                              <p className="text-xs text-muted-foreground truncate">
                                {foundUser.email}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => inviteToChat(foundUser.id)}
                        disabled={invitingUserId === foundUser.id}
                      >
                        {invitingUserId === foundUser.id
                          ? 'Gonderiliyor...'
                          : 'Davet Et'}
                      </Button>
                    </div>
                  ))}
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={showNewGroup} onOpenChange={setShowNewGroup}>
          <DialogTrigger asChild>
            <Button variant="outline" className="flex-1" size="sm">
              Yeni Grup
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Yeni Grup Oluştur</DialogTitle>
            </DialogHeader>
            <div className="py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">
                  Grup Adı
                </label>
                <Input
                  type="text"
                  placeholder="Grup adı girin..."
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                />
              </div>
              <Button
                onClick={createGroup}
                disabled={creating || !newGroupName.trim()}
                className="w-full"
              >
                {creating ? 'Oluşturuluyor...' : 'Grup Oluştur'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
