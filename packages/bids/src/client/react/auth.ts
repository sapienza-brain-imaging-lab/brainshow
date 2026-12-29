import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBidsClient } from './context'
import { authKey, options } from './queries'

/** Who is the user, and functions to change it */
export function useAuth() {
  const client = useBidsClient()
  const queryClient = useQueryClient()
  const { data, error } = useQuery({
    ...options,
    queryKey: authKey(client),
    queryFn: ({ signal }) => client.auth.status(signal)
  })
  const { mutate: logout, error: logoutError } = useMutation({
    mutationFn: () => client.auth.logout(),
    // Also forgets all the data and images in memory
    onSuccess: () => window.location.reload()
  })
  const refresh = async () => {
    const status = await client.auth.status()
    queryClient.setQueryData(authKey(client), status)
    return status
  }
  const {
    mutate: loginWithPassword,
    error: passwordError,
    isPending: isCheckingPassword
  } = useMutation({
    mutationFn: async (data: { user: string; password: string }) => {
      await client.auth.loginWithPassword(data.user, data.password)
      await refresh()
    }
  })
  return {
    /** Whether the server has replied: until then, the rest is not known */
    isReady: !!data,
    /** Whether everybody has the same permissions, as the server has no plugins */
    isOpen: data?.isOpen ?? false,
    /**
     * How users can log in, to see more datasets: "redirect" with login(), "password"
     * with loginWithPassword()
     */
    logins: data?.logins ?? [],
    /** Who logged in */
    user: data?.user,
    /** Subjects that can be seen, when the rest of their dataset cannot */
    subjects: data?.subjects ?? [],
    error,
    login: client.auth.login,
    loginError: client.auth.getLoginError(),
    loginWithPassword,
    isCheckingPassword,
    passwordError,
    /**
     * Sends an "Authorization" header with all the next requests, or stops if it is
     * undefined. Returns the new status, that tells whether it was refused.
     */
    authorize: async (value: string | undefined) => {
      client.auth.setAuthorization(value)
      return refresh()
    },
    /** Whether the user can add and remove datasets */
    canManage: data?.canManage ?? false,
    /** App that shows the images, if there is one */
    viewerUrl: data?.viewerUrl,
    /** Names of the extensions of the server */
    extensions: data?.extensions ?? [],
    logout: () => logout(),
    logoutError
  }
}
