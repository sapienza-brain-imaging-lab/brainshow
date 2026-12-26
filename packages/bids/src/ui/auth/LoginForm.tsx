import {
  Alert,
  Button,
  Divider,
  PasswordInput,
  Stack,
  TextInput
} from '@mantine/core'
import { useState } from 'react'
import { type LoginError, useAuth } from '../../client'

const messages: Record<LoginError, string> = {
  expired: 'The login took too long: please try again.',
  failed: 'The login failed: please try again.'
}

/** The ways to log in that the server has */
export const LoginForm = () => {
  const { logins, login, loginError } = useAuth()
  const [first, second] = logins
  return (
    <Stack w={280}>
      {loginError && <Alert color="orange">{messages[loginError]}</Alert>}
      {logins.includes('redirect') && (
        <Button onClick={login}>
          {second ? 'Log in with your account' : 'Log in'}
        </Button>
      )}
      {first && second && <Divider label="or" />}
      {logins.includes('password') && <PasswordForm />}
    </Stack>
  )
}

const PasswordForm = () => {
  const { loginWithPassword, isCheckingPassword, passwordError } = useAuth()
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        loginWithPassword({ user, password })
      }}
    >
      <Stack>
        <TextInput
          label="User"
          autoComplete="username"
          autoCapitalize="none"
          value={user}
          onChange={({ currentTarget }) => setUser(currentTarget.value)}
        />
        <PasswordInput
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={({ currentTarget }) => setPassword(currentTarget.value)}
          error={passwordError?.message}
        />
        <Button
          type="submit"
          loading={isCheckingPassword}
          disabled={!user.trim() || !password}
        >
          Log in
        </Button>
      </Stack>
    </form>
  )
}
