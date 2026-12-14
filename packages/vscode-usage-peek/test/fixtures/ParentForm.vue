<script setup lang="ts">
import UserForm from './UserForm.vue'
</script>

<template>
  <UserForm @submit="handleSubmit" v-on:cancel="handleCancel" />
  <user-form @refresh="reload" />
</template>
