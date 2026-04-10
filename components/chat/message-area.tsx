'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import Image from 'next/image'

interface Message {
  id: string
  content: string
  sender_id: string
  sender_name: string
  sender_avatar?: string
  created_at: string
  is_read: boolean
  message_type: 'text' | 'image' | 'audio' | 'file'
}

interface MessageAreaProps {
  conversationId?: string
}

export function MessageArea({ conversationId }: MessageAreaProps) {
  const [messages, setMessages] = useState<Message[]>([])
  const [senderNames, setSenderNames] = useState<Record<string, string>>({})
  const [newMessage, setNewMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [user, setUser] = useState<any>(null)

  useEffect(() => {
    const loadUser = async () => {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      setUser(user)
    }
    loadUser()
  }, [])

  useEffect(() => {
    if (!conversationId) {
      setMessages([])
      setLoading(false)
      return
    }

    const loadMessages = async () => {
      const supabase = createClient()
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })

      if (data) {
        const loadedMessages = data as any[]
        setMessages(loadedMessages)

        const uniqueSenderIds = Array.from(
          new Set(
            loadedMessages
              .map((message) => message.sender_id)
              .filter(Boolean)
          )
        )

        if (uniqueSenderIds.length > 0) {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id, display_name, full_name, email')
            .in('id', uniqueSenderIds)

          const nextSenderNames: Record<string, string> = {}
          ;(profiles || []).forEach((profile: any) => {
            nextSenderNames[profile.id] =
              profile.display_name ||
              profile.full_name ||
              profile.email ||
              'Kullanici'
          })
          setSenderNames(nextSenderNames)
        } else {
          setSenderNames({})
        }
      }
      setLoading(false)
    }

    loadMessages()

    // Realtime subscription
    const supabase = createClient()
    const subscription = supabase
      .channel(`messages:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as Message])
        }
      )
      .subscribe()

    return () => {
      subscription.unsubscribe()
    }
  }, [conversationId])

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() || !conversationId || !user) return

    setSending(true)
    try {
      const supabase = createClient()
      await supabase.from('messages').insert({
        conversation_id: conversationId,
        sender_id: user.id,
        content: newMessage,
        message_type: 'text',
        is_read: false,
      })
      setNewMessage('')
    } catch (error) {
      console.error('Error sending message:', error)
    } finally {
      setSending(false)
    }
  }

  const getSenderLabel = (message: Message) => {
    if (message.sender_id === user?.id) return 'Sen'
    return senderNames[message.sender_id] || 'Kullanici'
  }

  if (!conversationId) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground">
        Sohbet seçin
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            Mesajlar yükleniyor...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground">
            Henüz mesaj yok
          </div>
        ) : (
          messages.map((message) => {
            const isOwnMessage = message.sender_id === user?.id
            return (
            <div
              key={message.id}
              className={`flex w-full ${
                isOwnMessage ? 'justify-end' : 'justify-start'
              }`}
            >
              <div
                className={`flex gap-3 ${
                  isOwnMessage ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
              {message.sender_avatar && (
                <Image
                  src={message.sender_avatar}
                  alt={message.sender_name}
                  width={32}
                  height={32}
                  className="w-8 h-8 rounded-full object-cover"
                />
              )}
              <div
                className={`max-w-xs md:max-w-md px-4 py-2 rounded-lg ${
                  isOwnMessage
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-foreground'
                }`}
              >
                <p
                  className={`text-[11px] font-semibold opacity-80 mb-1 ${
                    isOwnMessage ? 'text-right' : 'text-left'
                  }`}
                >
                  {getSenderLabel(message)}
                </p>
                <p className="text-sm">{message.content}</p>
                <p className="text-xs opacity-70 mt-1">
                  {new Date(message.created_at).toLocaleTimeString('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              </div>
            </div>
          )})
        )}
      </div>

      {/* Input */}
      <div className="p-4 border-t border-border">
        <form onSubmit={handleSendMessage} className="flex gap-2">
          <Input
            type="text"
            placeholder="Mesaj yazın..."
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            disabled={sending}
            className="flex-1"
          />
          <Button type="submit" disabled={sending || !newMessage.trim()}>
            Gönder
          </Button>
        </form>
      </div>
    </div>
  )
}
