import { Center, Loader, Stack, Title } from '@mantine/core'
import type { ReactNode } from 'react'
import { useAuth } from '../../client'
import { ErrorMessage } from '../common/ErrorMessage'
import { LoginForm } from './LoginForm'

export type LoginGateProps = { title: string; children: ReactNode }

/** Asks to log in before showing its content, if the server has a login */
export const LoginGate = ({ title, children }: LoginGateProps) => {
  const { isReady, logins, user, error } = useAuth()
  if (error) return <ErrorMessage error={error} />
  if (!isReady)
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    )
  if (logins.length === 0 || user) return children
  return (
    <Center h="100vh" p="md">
      <Stack align="center">
        <Title order={1} size="h2">
          {title}
        </Title>
        <LoginForm />
      </Stack>
    </Center>
  )
}
