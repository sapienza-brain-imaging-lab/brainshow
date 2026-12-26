import { Alert } from '@mantine/core'

export const ErrorMessage = ({ error }: { error: Error }) => (
  <Alert color="red" title="Something went wrong" m="md">
    {error.message}
  </Alert>
)
