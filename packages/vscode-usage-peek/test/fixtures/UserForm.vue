<script setup lang="ts">
const emit = defineEmits<{
  submit: [value: string]
  cancel: []
}>()

const dispatch = defineEmits(['refresh'])

function submitForm() {
  emit('submit', 'value')
}

dispatch('refresh')
</script>

<template>
  <form @submit.prevent="submitForm">
    <button type="submit">Submit</button>
  </form>
</template>
