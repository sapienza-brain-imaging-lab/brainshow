import { Button, Group, Popover, Text } from '@mantine/core'
import { useAuth } from '../../client'
import { LoginForm } from './LoginForm'

/** Lets users log in and out, if the server allows it */
export const LoginButton = () => {
  const { logins, user, logout, logoutError } = useAuth()
  if (logins.length === 0) return null
  return user ? (
    <Group wrap="nowrap">
      <Text size="sm" c="dimmed" visibleFrom="lg">
        {user.name}
      </Text>
      {logoutError && (
        <Text size="sm" c="red" role="alert">
          Logout failed
        </Text>
      )}
      <Button variant="default" size="xs" onClick={logout}>
        Log out
      </Button>
    </Group>
  ) : (
    <Popover trapFocus>
      <Popover.Target>
        <Button size="xs">Log in</Button>
      </Popover.Target>
      <Popover.Dropdown>
        <LoginForm />
      </Popover.Dropdown>
    </Popover>
  )
}
